import { useCallback, useEffect, useState } from 'react';

// Loads data for a key (an id, or an array of strings) with `loader(key)`, which must be a
// stable function (defined outside the component). Ignores stale responses when the key changes.
//   const { data, loading, error, reload } = useAsync(id, loadStay);
// Pass key = null (or undefined) to skip loading. Keys are compared by value, so an array
// literal such as [path, id] is safe: it does not start a new request on every render.
const useAsync = (key, loader) => {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState({ token: null, data: null, error: null });
  const keyJson = key == null ? null : JSON.stringify(key);
  const token = keyJson === null ? null : `${keyJson}#${nonce}`;

  useEffect(() => {
    if (keyJson === null) return undefined;
    let active = true;
    const requestToken = `${keyJson}#${nonce}`;
    Promise.resolve()
      .then(() => loader(JSON.parse(keyJson)))
      .then((data) => active && setState({ token: requestToken, data, error: null }))
      .catch((error) => active && setState({ token: requestToken, data: null, error }));
    return () => {
      active = false;
    };
  }, [keyJson, nonce, loader]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const current = state.token === token;
  // Keep showing the previous data while reloading, so lists don't flash empty.
  return {
    data: current ? state.data : (state.data ?? null),
    error: current ? state.error : null,
    loading: token !== null && !current,
    reload
  };
};

export default useAsync;
