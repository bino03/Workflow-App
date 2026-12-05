import api from '@/api';
import type { ArtifactView } from '@/types/artifacts';

export async function getArtifacts(projectPath: string): Promise<ArtifactView[]> {
  return (await api.get<ArtifactView[]>('/artifacts', { params: { projectPath } })).data;
}

/** Apaga só a cópia local; o artefacto no claude.ai fica. */
export async function deleteArtifact(artifactId: string): Promise<void> {
  await api.delete(`/artifacts/${artifactId}`);
}

/** ADR 0046: apaga o ficheiro do relatório em `<projeto>/artifacts/`. */
export async function deleteReport(projectPath: string, name: string): Promise<void> {
  await api.delete('/artifacts/report', { params: { projectPath, name } });
}

/** Apaga o que "apagar" quer dizer para este artefacto: a cópia de um publicado, o ficheiro de um relatório. */
export async function removeArtifact(projectPath: string, artifact: ArtifactView): Promise<void> {
  if (artifact.kind === 'report' && artifact.name) await deleteReport(projectPath, artifact.name);
  else await deleteArtifact(artifact.id);
}

/** O texto de um relatório Markdown (até 2 MB). */
export async function getReportText(projectPath: string, name: string): Promise<string> {
  return (await api.get<string>('/artifacts/report', { params: { projectPath, name }, responseType: 'text' })).data;
}

/** Um link de vista com token (12 h, só este artefacto), relativo à origem da app: `/artifact-view/<token>/<página>`. */
export async function getArtifactViewUrl(projectPath: string, artifact: Pick<ArtifactView, 'kind' | 'id' | 'name'>): Promise<string> {
  const body =
    artifact.kind === 'report' ? { kind: 'report', projectPath, name: artifact.name } : { kind: 'published', artifactId: artifact.id };
  return (await api.post<{ url: string }>('/artifacts/view', body)).data.url;
}
