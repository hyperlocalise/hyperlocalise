/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { ReleaseLoad } from "./release-load";

type Fixture<T> = ReleaseLoad<T> & { isFetching: boolean };

const settled = { isPending: false, isFetching: false, isError: false, error: null };

export const loaded = <T>(data: T): Fixture<T> => ({ ...settled, data, refetch: () => undefined });

export const loading: Fixture<never> = {
  ...settled,
  data: undefined,
  isPending: true,
  isFetching: true,
  refetch: () => undefined,
};

export const notLoaded = (message: string): Fixture<never> => ({
  ...settled,
  data: undefined,
  isError: true,
  error: new Error(message),
  refetch: () => undefined,
});
