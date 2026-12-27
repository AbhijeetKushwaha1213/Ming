import type { CitationVerificationStatus, SourceLocation } from '../../server/groundingTypes.ts';

export type ResourceType = 'NOTE' | 'LINK' | 'PDF' | 'PPTX' | 'VIDEO' | 'AUDIO';

export interface ResourceItem {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  type: ResourceType;
  noteContent?: string | null;
  linkUrl?: string | null;
  fileUrl?: string | null;
  storagePath?: string | null;
  folder?: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateResourceInput {
  title: string;
  description?: string;
  type: ResourceType;
  noteContent?: string;
  linkUrl?: string;
  fileUrl?: string;
  storagePath?: string;
  folder?: string;
  tags?: string[];
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  unit?: 'percent' | 'points';
}

export type EvidenceType =
  | 'TEXT_PASSAGE'
  | 'EQUATION'
  | 'DIAGRAM'
  | 'TRANSCRIPT'
  | 'VIDEO_FRAME';

export type TimingPrecision = 'SEGMENT' | 'WORD' | 'FRAME';

export interface RagChunkLocation {
  source_type: string;
  page_number?: number | null;
  page_label?: string | null;
  physical_page_index?: number | null;
  slide_number?: number | null;
  timestamp_start?: number | null;
  timestamp_end?: number | null;
  timing_precision?: TimingPrecision;
  is_diagram?: boolean;
  diagram_caption?: string;
  bounding_box?: BoundingBox | null;
  regions?: BoundingBox[] | null;
  has_precise_coordinates?: boolean;
  localization_confidence?: number | null;
  evidence_type?: EvidenceType;
  equation_crop_data?: string | null;
  equation_notation?: string | null;
  surrounding_context?: string | null;
  uncertainty_note?: string | null;
  uncertainty_score?: number | null;
}

export interface RagChunk {
  chunk_id: string;
  score: number;
  text: string;
  topic?: string;
  subtopic?: string;
  source_id?: string;
  document_id?: string;
  user_id?: string;
  location: RagChunkLocation;
  is_diagram?: boolean;
  diagram_caption?: string;
}

export interface RagSearchResponse {
  query: string;
  total_results: number;
  results: RagChunk[];
}

export interface RagIngestResponse {
  success: boolean;
  jobId: string;
  sourceId: string;
  documentId: string;
  sourceType: string;
  topic: string;
  subtopic: string;
  chunkCount: number;
  previewChunks: Array<{
    chunk_id: string;
    page_number?: number | null;
    slide_number?: number | null;
    timestamp_start?: number | null;
    timestamp_end?: number | null;
    snippet: string;
  }>;
}

export interface RagJobStatus {
  job_id: string;
  status: 'pending' | 'processing' | 'embedding_and_storing' | 'completed' | 'failed';
  progress?: number;
  chunks_extracted?: number;
  chunk_count?: number;
  error?: string;
}

export interface CitationData {
  citation_id?: string;
  citation_number?: number; // 1-based index e.g. 1 for [1]
  chunk_id: string;
  source_id?: string;
  document_id?: string;
  resource_id?: string;
  source_title?: string;
  source_type: string;
  page_number?: number | null;
  page_label?: string | null;
  physical_page_index?: number | null;
  slide_number?: number | null;
  timestamp_start?: number | null;
  timestamp_end?: number | null;
  timing_precision?: TimingPrecision;
  is_diagram?: boolean;
  diagram_caption?: string;
  citation_label: string;
  snippet?: string;
  excerpt?: string;
  verification_status?: CitationVerificationStatus | string;
  location?: SourceLocation;
  bounding_box?: BoundingBox | null;
  regions?: BoundingBox[] | null;
  has_precise_coordinates?: boolean;
  localization_confidence?: number | null;
  evidence_type?: EvidenceType;
  equation_crop_data?: string | null;
  equation_notation?: string | null;
  surrounding_context?: string | null;
  uncertainty_note?: string | null;
  uncertainty_score?: number | null;
}

export interface GroundedChatResponse {
  response: string;
  citations: CitationData[];
  grounded: boolean;
  insufficient_evidence: boolean;
  retrieved_count?: number;
}

/**
 * Canonical Phase 3 Grounding Contracts (Re-exported for Frontend Consumers)
 */
export type {
  CanonicalEvidence,
  GroundedClaim,
  ClaimSupportStatus,
  VerifiedCitation,
  CitationVerificationStatus,
  SourceLocation,
  GroundedAnswerContract,
  SourceType,
  ExtractionMethod,
} from '../../server/groundingTypes.ts';

