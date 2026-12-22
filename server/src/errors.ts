/** An error whose message was written for the person using the product. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

/** A file that cannot become a document. Reported per file, never as a crash. */
export class RejectedFile extends AppError {
  constructor(code: string, message: string) {
    super(422, code, message);
    this.name = 'RejectedFile';
  }
}
