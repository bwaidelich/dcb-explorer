import { privateNetworkOptions } from './client';

/**
 * Whether the browser lets this page reach a store on the own machine or
 * network. `null` if it needs no permission or the browser does not tell.
 */
export async function networkPermission(url: string, pageProtocol?: string): Promise<PermissionState | null> {
  const { targetAddressSpace } = privateNetworkOptions(url, pageProtocol);
  if (!targetAddressSpace) return null;
  // Chrome had one permission for both before it split them.
  for (const name of [`${targetAddressSpace}-network`, 'local-network-access']) {
    try {
      return (await navigator.permissions.query({ name: name as PermissionName })).state;
    } catch {
      // This browser does not know the name.
    }
  }
  return null;
}
