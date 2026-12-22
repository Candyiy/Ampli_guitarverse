import type { EngineCommand, EngineEvent, EngineEventHandler } from '../../types';

type CommandHandler = (command: EngineCommand) => void;

export class CommandBus {
  private readonly handlers = new Set<EngineEventHandler>();
  private commandHandler: CommandHandler | null = null;

  bindEngine(handler: CommandHandler): void {
    this.commandHandler = handler;
  }

  send(command: EngineCommand): void {
    this.commandHandler?.(command);
  }

  on(handler: EngineEventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(event: EngineEvent): void {
    for (const handler of [...this.handlers]) {
      handler(event);
    }
  }
}
