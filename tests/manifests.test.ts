import { afterEach, describe, expect, it, vi } from 'vitest';
import publicManifest from '../public/agent-manifest.json';
import wellKnownManifest from '../public/.well-known/agent-manifest.json';
import publicNetwork from '../public/grant_mesh.network.json';
import publicLinks from '../public/links.json';
import {
  FALLBACK_AGENT_MANIFEST, FALLBACK_LINKS, FALLBACK_NETWORK_GRAPH, OAW_ARTIFACT_PATHS,
  evaluateConformance, loadOawArtifacts,
} from '../src/data/manifests';
import { BYOK_PRESETS } from '../src/engine/byok';
import { CONSENT_MODES } from '../src/types/mesh';

afterEach(() => vi.unstubAllGlobals());

describe('static OAW artifacts', () => {
  it('keeps runtime consent modes and provider presets aligned with public metadata', () => {
    expect(publicManifest).toEqual(FALLBACK_AGENT_MANIFEST);
    expect(publicNetwork).toEqual(FALLBACK_NETWORK_GRAPH);
    expect(publicLinks).toEqual(FALLBACK_LINKS);
    expect(publicManifest.security.consent_modes).toEqual(CONSENT_MODES);
    const presetIds = Object.keys(BYOK_PRESETS).filter((id) => id !== 'custom');
    expect(publicManifest.llm_router.presets.map(({ id }) => id)).toEqual(presetIds);
    for (const [id, preset] of Object.entries(BYOK_PRESETS)) {
      if (id === 'custom') continue;
      expect(publicManifest.llm_router.presets).toContainEqual(expect.objectContaining({
        id, base_url: preset.baseUrl, default_model: preset.defaultModel,
      }));
    }
  });

  it('keeps .well-known/agent-manifest.json aligned and resolves parent artifact URLs', () => {
    const {
      entry_url: rootEntry,
      network_graph: rootNetwork,
      peer_links: rootLinks,
      ...rootShared
    } = publicManifest;
    const {
      entry_url: wellKnownEntry,
      network_graph: wellKnownNetwork,
      peer_links: wellKnownLinks,
      ...wellKnownShared
    } = wellKnownManifest;

    expect(wellKnownShared).toEqual(rootShared);
    expect([rootEntry, rootNetwork, rootLinks]).toEqual([
      './', './grant_mesh.network.json', './links.json',
    ]);
    expect([wellKnownEntry, wellKnownNetwork, wellKnownLinks].map((target) =>
      new URL(target, 'https://host.example/project/.well-known/agent-manifest.json').pathname,
    )).toEqual([
      '/project/', '/project/grant_mesh.network.json', '/project/links.json',
    ]);
  });

  it('loads each artifact relative to the current deployment directory', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(publicManifest))
      .mockResolvedValueOnce(Response.json(publicNetwork))
      .mockResolvedValueOnce(Response.json(publicLinks));
    vi.stubGlobal('fetch', request);
    const artifacts = await loadOawArtifacts();

    expect(request.mock.calls.map(([path]) => path)).toEqual(Object.values(OAW_ARTIFACT_PATHS));
    expect(Object.values(OAW_ARTIFACT_PATHS).map((path) =>
      new URL(path, 'https://host.example/project/').pathname,
    )).toEqual([
      '/project/agent-manifest.json', '/project/grant_mesh.network.json', '/project/links.json',
    ]);
    expect(artifacts.loadedFromStaticPublic).toBe(true);
    expect(evaluateConformance(artifacts).every(({ passed }) => passed)).toBe(true);
  });

  it.each([
    () => Promise.resolve(new Response('', { status: 404 })),
    () => Promise.resolve(new Response('<html></html>')),
    () => Promise.reject(new Error('Offline')),
  ])('falls back to a complete bundled artifact set when loading fails', async (fetchArtifact) => {
    vi.stubGlobal('fetch', vi.fn(fetchArtifact));
    await expect(loadOawArtifacts()).resolves.toEqual({
      manifest: FALLBACK_AGENT_MANIFEST, network: FALLBACK_NETWORK_GRAPH,
      links: FALLBACK_LINKS, loadedFromStaticPublic: false,
    });
  });
});
