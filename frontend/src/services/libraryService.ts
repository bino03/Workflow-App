import api from '@/api';
import type { LibraryList, SkillEntry, StackEntry, StructureCatalog, ThemeEntry } from '@/types/library';

export async function getStacks(): Promise<LibraryList<StackEntry>> {
  return (await api.get<LibraryList<StackEntry>>('/library/stacks')).data;
}

export async function getThemes(): Promise<LibraryList<ThemeEntry>> {
  return (await api.get<LibraryList<ThemeEntry>>('/library/themes')).data;
}

export async function getStructures(): Promise<StructureCatalog> {
  return (await api.get<StructureCatalog>('/library/structures')).data;
}

export async function getSkills(): Promise<LibraryList<SkillEntry>> {
  return (await api.get<LibraryList<SkillEntry>>('/library/skills')).data;
}

