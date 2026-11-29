export type ResourceCategory =
  | "General"
  | "Syllabus"
  | "Lab Manual"
  | "Lecture Notes"
  | "Reference";

export const RESOURCE_CATEGORIES: ResourceCategory[] = [
  "General",
  "Syllabus",
  "Lab Manual",
  "Lecture Notes",
  "Reference",
];

export interface ClassResourceResponse {
  id: number;
  class_id: number;
  subject_id: number | null;
  title: string;
  description: string | null;
  category: string;
  file_name: string | null;
  file_size: number | null;
  external_url: string | null;
  uploaded_by_id: number | null;
  uploader_name: string | null;
  created_at: string;
  updated_at: string;
  download_url: string | null;
}

