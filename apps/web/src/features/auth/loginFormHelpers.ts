export interface LoginFormValues {
  email: string;
  password: string;
}

/**
 * Reads credentials from the submitted HTMLFormElement first (supporting native
 * browser / Chrome Password Manager autofill even when React missed a synthetic
 * change event), falling back to React state values.
 */
export function extractSubmittedLoginCredentials(
  form: HTMLFormElement | null,
  stateValues: LoginFormValues
): LoginFormValues {
  if (!form || typeof FormData === 'undefined') {
    return stateValues;
  }

  const formData = new FormData(form);
  const rawUsername = formData.get('username');
  const rawPassword = formData.get('password');

  const domEmail = typeof rawUsername === 'string' ? rawUsername : '';
  const domPassword = typeof rawPassword === 'string' ? rawPassword : '';

  return {
    email: domEmail || stateValues.email,
    password: domPassword || stateValues.password
  };
}
