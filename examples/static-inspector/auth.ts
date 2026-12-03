import { govern } from '@nanostate/core';

export const AuthGovernor = govern('AuthGovernor', ({ state }) => {
  /** @nanoState transaction */
  const login = state('login', '');
  /** @nanoState common */
  const loading = state('loading', false);
  /** @nanoState consequence */
  const session = state('session', '');

  login.signal(0, 'startLoading', async context => {
    await context.set(loading, true, { silent: true });
  });
  login.signal(1, 'authenticate', async context => {
    await context.set(session, context.value, { silent: true });
  });
  login.signal(2, 'stopLoading', async context => {
    await context.set(loading, false, { silent: true });
  });
  return { login, loading, session };
});
