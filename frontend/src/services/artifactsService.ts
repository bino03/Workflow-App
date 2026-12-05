import api from '@/api';
import type { ArtifactView } from '@/types/artifacts';

export async function getArtifacts(projectPath: string): Promise<ArtifactView[]> {
  return (await api.get<ArtifactView[]>('/artifacts', { params: { projectPath } })).data;
}

/** Apaga só a cópia local; o artefacto no claude.ai fica. */
export async function deleteArtifact(artifactId: string): Promise<void> {
  await api.delete(`/artifacts/${artifactId}`);
}

/** Um link de vista com token (12 h, só este artefacto), relativo à origem da app: `/artifact-view/<token>/<página>`. */
export async function getArtifactViewUrl(artifactId: string): Promise<string> {
  return (await api.post<{ url: string }>('/artifacts/view', { kind: 'published', artifactId })).data.url;
}
