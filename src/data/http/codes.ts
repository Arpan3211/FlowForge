// The error codes of the workflow API, shared by the server and the client.
export const API_HEADER = "x-flowforge";
/** Which account the sender believes it is using. */
export const USER_HEADER = "x-flowforge-user";

export type ApiErrorCode =
  | "signed_out"
  | "account_changed"
  | "forbidden"
  | "rate_limited"
  | "too_large"
  | "invalid_request"
  | "not_found"
  | "version_not_found"
  | "run_not_found"
  | "revision_conflict"
  | "already_published"
  | "invalid_graph"
  | "corrupt"
  | "quota"
  | "unavailable"
  | "server_error";

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  reason?: string;
}
