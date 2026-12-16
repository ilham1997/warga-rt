export function canAny(permissions: string[], required?: string | string[]): boolean {
  if (!required) {
    return true;
  }

  const list = Array.isArray(required) ? required : [required];

  return list.some((permission) => permissions.includes(permission));
}
