import { govern } from '@nanostate/core';

export const AuthGovernor = govern('AuthGovernor', ({ state }) => {
  /** @nanoState transaction */
  const login = state('login', '');
  /** @nanoState common */
  const loading = state('loading', false);
  /** @nanoState consequence */
  const session = state('session', '');
  /** @nanoState common */
  const profile = state('profile', '');

  login.signal(0, 'startLoading', async context => {
    await context.set(loading, true, { silent: true });
    context.emit(loading);
  });
  login.signal('0.0', 'prepare', () => {});
  login.signal('0.1', 'validate', () => {}, { end: true });

  login.signal(1, 'authenticate', async context => {
    await context.set(session, context.value, { silent: true });
  });
  login.signal(2, 'loadProfile', async context => {
    await context.set(profile, context.value, { silent: true });
  });
  login.parallel([1, 2]);

  login.signal(3, 'primarySession', async context => {
    await context.set(session, context.value, { silent: true });
  });
  login.signal(4, 'fallbackSession', async context => {
    await context.set(session, 'guest', { silent: true });
  });
  login.parallel([3, 4], {
    Priority: ({ candidates }) => candidates[0]?.value
  });

  login.signal(5, 'stopLoading', async context => {
    await context.set(loading, false, { silent: true });
    context.emit(session, profile, loading);
  });
  return { login, loading, session, profile };
});
