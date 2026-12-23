function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Validate the shared ProviderTableContext shape used by normalized snapshots,
 * delivered provider metadata, and validation. Recursively checks nested
 * `tables` entries so adapter output and delivered payloads share one contract.
 */
export function tableContextErrors(value, path = 'tableContext', depth = 0) {
  const errors = [];
  if (value === undefined || value === null) {
    return errors;
  }
  if (!isObject(value)) {
    errors.push(`${path} must be an object when present.`);
    return errors;
  }
  if (!isNonEmptyString(value.tableType)) {
    errors.push(`${path}.tableType must be a non-empty string.`);
  }
  for (const field of ['strengthState', 'scoreState', 'venue', 'note']) {
    if (value[field] !== undefined && !isNonEmptyString(value[field])) {
      errors.push(`${path}.${field} must be a non-empty string when present.`);
    }
  }
  if (value.settings !== undefined && !isObject(value.settings)) {
    errors.push(`${path}.settings must be an object when present.`);
  }
  if (value.tables !== undefined) {
    if (!isObject(value.tables)) {
      errors.push(`${path}.tables must be an object when present.`);
    } else if (depth >= 6) {
      errors.push(`${path}.tables nesting is too deep.`);
    } else {
      for (const [key, table] of Object.entries(value.tables)) {
        errors.push(...tableContextErrors(table, `${path}.tables.${key}`, depth + 1));
      }
    }
  }
  return errors;
}

export function cloneTableContextValue(value, context) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      cloneTableContextValue(item, `${context}[${index}]`),
    );
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        cloneTableContextValue(item, `${context}.${key}`),
      ]),
    );
  }
  throw new Error(`${context} must contain only JSON values.`);
}
