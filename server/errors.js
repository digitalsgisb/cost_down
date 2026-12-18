// An error whose message is safe to show to the user with the given HTTP status.
export const httpError = (status, message) => Object.assign(Error(message), { status });
