import Anthropic, { APIConnectionError, APIError } from "@anthropic-ai/sdk";

export type JsonSchema = Record<string, unknown>;

export interface GenerationOptions {
  /** Output ceiling; structured outputs that exceed it truncate into unparseable JSON. */
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LanguageGenerator {
  isAvailable(): boolean;
  generateText(system: string, user: string, options?: GenerationOptions): Promise<string>;
  generateStructured<T>(
    system: string,
    user: string,
    schema: JsonSchema,
    options?: GenerationOptions,
  ): Promise<T>;
}

export class LanguageGenerationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

let client: Anthropic | undefined;

export function isAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function model(): string {
  return process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8";
}

function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

function errorMessage(error: unknown): string {
  if (error instanceof APIConnectionError) return `Language API connection failed: ${error.message}`;
  if (error instanceof APIError) return `Language API request failed (${error.status}): ${error.message}`;
  return error instanceof Error ? error.message : "Unknown language API failure.";
}

async function createMessage(
  system: string,
  user: string,
  outputSchema?: JsonSchema,
  options?: GenerationOptions,
): Promise<string> {
  if (!isAvailable()) throw new LanguageGenerationError("Language API is unavailable.");
  try {
    const response = await getClient().messages.create(
      {
        model: model(),
        max_tokens: options?.maxTokens ?? 1500,
        system,
        messages: [{ role: "user", content: user }],
        ...(outputSchema
          ? { output_config: { format: { type: "json_schema" as const, schema: outputSchema } } }
          : {}),
      },
      { timeout: options?.timeoutMs ?? 20_000, maxRetries: 1 },
    );
    return response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();
  } catch (error) {
    throw new LanguageGenerationError(errorMessage(error), { cause: error });
  }
}

export const anthropicGenerator: LanguageGenerator = {
  isAvailable,
  generateText: (system, user, options) => createMessage(system, user, undefined, options),
  async generateStructured<T>(
    system: string,
    user: string,
    schema: JsonSchema,
    options?: GenerationOptions,
  ): Promise<T> {
    const text = await createMessage(system, user, schema, options);
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      throw new LanguageGenerationError("Language API returned invalid structured output.", {
        cause: error,
      });
    }
  },
};
