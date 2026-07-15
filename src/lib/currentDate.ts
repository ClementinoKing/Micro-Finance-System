export function getCurrentDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function getCurrentDateObject(): Date {
  return new Date(`${getCurrentDate()}T00:00:00Z`);
}
