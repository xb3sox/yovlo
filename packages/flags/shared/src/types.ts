import type {
  EvaluationContext,
  Provider as WebProvider,
} from "@openfeature/web-sdk";

export type FlagsEvaluationContext = EvaluationContext;

export interface FlagsClientStrategy {
  getProvider: () => WebProvider;
  syncContext?: (
    context: FlagsEvaluationContext | null,
  ) => void | Promise<void>;
}
