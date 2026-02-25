export type CheckStatus = "pass" | "warning" | "fail";

export interface SeoCheckResult {
  status: CheckStatus;
  message: string;
  value?: string;
}

export type SeoChecks = Record<string, SeoCheckResult>;

export interface SeoScanData {
  url: string;
  scannedAt: string;
  score: number;
  checks: SeoChecks;
}

export interface ApiSuccessResponse {
  success: true;
  data: SeoScanData;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse = ApiSuccessResponse | ApiErrorResponse;
