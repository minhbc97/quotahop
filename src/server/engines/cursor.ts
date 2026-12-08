import { parseJsonLine } from './json.ts';
import { EMPTY_USAGE, q, type EngineAdapter } from './types.ts';

/** Cursor's headless CLI reads the prompt from stdin in print mode and returns one JSON result. */
export const cursor: EngineAdapter = {
  command(agent, { resumeId, extraDirs }) {
    const parts = [agent.command.trim() || 'agent', '--print', '--output-format', 'json'];
    if (agent.model) parts.push('--model', q(agent.model));
    if (resumeId) parts.push('--resume', q(resumeId));
    for (const dir of extraDirs) parts.push('--add-dir', q(dir));
    if (agent.extraArgs.trim()) parts.push(agent.extraArgs.trim());
    return parts.join(' ');
  },

  parse(stdout, stderr, exitCode) {
    const result = parseJsonLine(stdout);
    if (!result || typeof result.result !== 'string') {
      return {
        text: stderr.trim() || stdout.trim() || `Cursor CLI exited with code ${exitCode}`,
        sessionId: null,
        usage: EMPTY_USAGE,
        isError: true,
      };
    }
    const rawUsage = result.usage && typeof result.usage === 'object' ? result.usage : {};
    const usage = rawUsage as Record<string, unknown>;
    return {
      text: result.result,
      sessionId: typeof result.session_id === 'string' ? result.session_id : null,
      usage: {
        inputTokens: numberValue(usage.inputTokens ?? usage.input_tokens),
        outputTokens: numberValue(usage.outputTokens ?? usage.output_tokens),
        cacheWriteTokens: numberValue(usage.cacheWriteTokens ?? usage.cache_write_tokens),
        cacheReadTokens: numberValue(usage.cacheReadTokens ?? usage.cache_read_tokens),
        costUsd: 0,
      },
      isError: result.is_error === true || exitCode !== 0,
    };
  },
};

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
