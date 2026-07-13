export interface ArchiveAnnotation {
  title?: string;
  tags: string[];
  favorite: boolean;
  hidden: boolean;
  collections: string[];
  updated_at: string;
}

export interface ArchiveCollection {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface ArchiveAnnotationStore {
  schema: 'sortilune.archive-annotations';
  schema_version: 1;
  updated_at: string;
  records: Record<string, ArchiveAnnotation>;
  collections: Record<string, ArchiveCollection>;
}

