/**
 * The projects' Vite dev servers for "play from here". Each runs as a VS Code
 * task, in a terminal the user sees and can stop, with the project's own Vite
 * on a free port; a project's server is reused while its task runs, and the
 * servers stop with the extension.
 */
import { Context, Deferred, Effect, FileSystem, Layer, Path, SynchronizedRef } from "effect"
import * as Net from "node:net"
import * as vscode from "vscode"
import { DevServerFailed, devServerTask } from "../domain/Problems.ts"
import { register } from "../host/Host.ts"

/** The task type, declared in package.json (`taskDefinitions`). */
const taskType = "sumi"

interface Server {
  readonly address: URL
  readonly execution: vscode.TaskExecution
}

export class DevServers extends Context.Service<DevServers, {
  /** Where the dev server of the project in `root` answers, starting it if it is not running. */
  address(root: string): Effect.Effect<URL, DevServerFailed>
}>()("@sumi/vscode/play/DevServers") {
  static readonly layer = Layer.effect(
    DevServers,
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const servers = yield* SynchronizedRef.make(new Map<string, Server>())
      yield* Effect.addFinalizer(() =>
        Effect.flatMap(SynchronizedRef.get(servers), (running) => Effect.sync(() => running.forEach(({ execution }) => execution.terminate())))
      )

      /** A port nothing listens on now, as the system hands one out. */
      const freePort = Effect.callback<number>((resume) => {
        const probe = Net.createServer()
        probe.once("error", (error) => resume(Effect.die(error)))
        probe.listen(0, "localhost", () => {
          const { port } = probe.address() as Net.AddressInfo
          probe.close(() => resume(Effect.succeed(port)))
        })
      })

      /** Resolves when the server answers, asking every 200 ms. */
      const answers = (address: URL) =>
        Effect.tryPromise(() => fetch(address, { method: "HEAD" })).pipe(
          Effect.tapError(() => Effect.sleep("200 millis")),
          Effect.eventually,
          Effect.asVoid
        )

      const start = Effect.fnUntraced(function*(root: string) {
        const vite = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "vite.cmd" : "vite")
        if (!(yield* fs.exists(vite).pipe(Effect.orElseSucceed(() => false)))) {
          return yield* new DevServerFailed({ root, reason: "NotInstalled" })
        }
        const port = yield* freePort
        const task = new vscode.Task(
          { type: taskType, port },
          vscode.workspace.getWorkspaceFolder(vscode.Uri.file(root)) ?? vscode.TaskScope.Workspace,
          devServerTask(root),
          "Sumi",
          new vscode.ShellExecution(vite, ["--port", String(port), "--strictPort"], { cwd: root })
        )
        task.isBackground = true
        task.presentationOptions = { reveal: vscode.TaskRevealKind.Silent }
        const stopped = yield* Deferred.make<void>()
        // Listens until `start` ends (`Effect.scoped`): afterwards the task's end is seen by `address`.
        yield* register(() =>
          vscode.tasks.onDidEndTask(({ execution }) => {
            if (execution.task.definition.type === taskType && execution.task.definition["port"] === port) {
              Deferred.doneUnsafe(stopped, Effect.void)
            }
          })
        )
        const execution = yield* Effect.promise(() => vscode.tasks.executeTask(task))
        const address = new URL(`http://localhost:${port}/`)
        yield* answers(address).pipe(
          Effect.raceFirst(Effect.flatMap(Deferred.await(stopped), () => new DevServerFailed({ root, reason: "Stopped" }))),
          Effect.timeoutOrElse({ duration: "1 minute", orElse: () => new DevServerFailed({ root, reason: "Silent" }) }),
          Effect.tapError(() => Effect.sync(() => execution.terminate()))
        )
        return { address, execution }
      }, Effect.scoped)

      return DevServers.of({
        address: Effect.fn("DevServers.address")(function*(root: string) {
          return yield* SynchronizedRef.modifyEffect(servers, (running) => {
            const server = running.get(root)
            return server !== undefined && vscode.tasks.taskExecutions.includes(server.execution)
              ? Effect.succeed([server.address, running] as const)
              : Effect.map(start(root), (started) => [started.address, new Map(running).set(root, started)] as const)
          })
        })
      })
    })
  )
}
