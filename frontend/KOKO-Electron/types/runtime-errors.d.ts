// HTTP/API errors from the existing KOKO backend contract.
declare global {
  interface Error {
    status?: number;
    detail?: unknown;
    error_code?: string;
    statusValue?: string;
    stage?: string;
    document_id?: string;
    version?: number;
    code?: string;
  }
}
export {};
