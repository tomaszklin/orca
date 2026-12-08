import { File } from 'expo-file-system'
import {
  fetchMobileWebBundle,
  type MobileWebBundleFetchProgress,
  type MobileWebBundleFetchResult
} from '../transport/web-bundle/mobile-web-bundle-fetch'
import {
  MobileWebBundleManifestReadSchema,
  type MobileWebBundleManifestRead
} from '../transport/web-bundle/mobile-web-bundle-reply-schemas'
import { readBuiltInPageEnabled } from '../speech/built-in-page-preference'

/**
 * Orca Voice fork: the page bundle built into this APK, served in place of the desktop's.
 *
 * `voice/build-apk.ps1` builds the page from the same source as this shell (the commit of the
 * desktop release it is paired with) and copies the tree into the Android assets under this
 * directory: `manifest.json` plus every asset at its manifest path. The manifest is parsed with the
 * same schema as a desktop's, which recomputes the build id from the asset list, so a tree that
 * does not match its manifest is refused rather than served.
 *
 * Triple slash on purpose: `asset://voice-page/…` would read `voice-page` as the URI's host.
 */
const EMBEDDED_ROOT = 'asset:///voice-page/'

function embeddedFile(path: string): File {
  return new File(`${EMBEDDED_ROOT}${path}`)
}

let manifestRead: Promise<MobileWebBundleManifestRead | null> | null = null

/** The built-in manifest, or null when this build carries none or it does not parse. */
/** The built-in page's manifest when it should be served (switched on and carried), otherwise null. */
export async function embeddedManifestInUse(): Promise<MobileWebBundleManifestRead | null> {
  return (await readBuiltInPageEnabled()) ? readEmbeddedManifest() : null
}

export function readEmbeddedManifest(): Promise<MobileWebBundleManifestRead | null> {
  manifestRead ??= (async () => {
    try {
      const raw: unknown = JSON.parse(await embeddedFile('manifest.json').text())
      return MobileWebBundleManifestReadSchema.parse(raw)
    } catch {
      return null
    }
  })()
  return manifestRead
}

/** The whole built-in bundle in the shape a desktop download produces, ready for the store. */
export async function fetchEmbeddedBundle(
  onProgress?: (progress: MobileWebBundleFetchProgress) => void
): Promise<MobileWebBundleFetchResult> {
  const startedAt = Date.now()
  const manifest = await readEmbeddedManifest()
  if (manifest === null) {
    throw new Error('this build carries no built-in page')
  }
  const assets = new Map<string, Uint8Array>()
  let receivedBytes = 0
  for (const asset of manifest.assets) {
    const bytes = await embeddedFile(asset.path).bytes()
    if (bytes.byteLength !== asset.byteLength) {
      throw new Error(
        `built-in page asset ${asset.path} is ${bytes.byteLength} bytes, not ${asset.byteLength}`
      )
    }
    assets.set(asset.path, bytes)
    receivedBytes += bytes.byteLength
    onProgress?.({
      completedAssets: assets.size,
      totalAssets: manifest.assets.length,
      receivedBytes,
      totalBytes: manifest.totalBytes
    })
  }
  return {
    manifest,
    assets,
    reused: [],
    totalBytes: manifest.totalBytes,
    elapsedMs: Date.now() - startedAt
  }
}

/** The page bundle the shell stages: the built-in one when it is in use, else the desktop's. */
export async function fetchPageBundle(
  args: Parameters<typeof fetchMobileWebBundle>[0]
): Promise<MobileWebBundleFetchResult> {
  return (await embeddedManifestInUse()) !== null
    ? fetchEmbeddedBundle(args.onProgress)
    : fetchMobileWebBundle(args)
}
