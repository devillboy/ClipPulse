import React, { useMemo, useState } from 'react';
import { Search, Play, Download, Trash2, ExternalLink } from 'lucide-react';
import type { ClipStatus, ProjectItem, ViralClip } from '../types';

interface LibraryViewProps {
  projects: ProjectItem[];
  clips: ViralClip[];
  onOpenClipInStudio: (clip: ViralClip) => void;
  onQuickExportClip: (clip: ViralClip) => void;
  onDeleteClip: (clipId: string) => void;
  onGoToClipper: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  projects,
  clips,
  onOpenClipInStudio,
  onQuickExportClip,
  onDeleteClip,
  onGoToClipper,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClipStatus>('all');

  const projectMap = useMemo(() => {
    const m = new Map<string, ProjectItem>();
    projects.forEach((p) => m.set(p.id, p));
    return m;
  }, [projects]);

  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clips.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.seoTitle.toLowerCase().includes(q) ||
        c.hashtags.some((h) => h.toLowerCase().includes(q))
      );
    });
  }, [clips, searchQuery, statusFilter]);

  return (
    <div className="max-w-[1280px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#222733] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Saved Clip Library</h1>
          <p className="text-sm text-[#94A3B8] mt-1 font-mono tabular-nums">
            {projects.length} projects · {clips.length} generated vertical clips
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles or hashtags..."
              className="pl-8 pr-3 py-2 text-xs bg-[#11141B] border border-[#222733] rounded-lg text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#E11D48] w-56"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#222733] rounded-lg">
            {(['all', 'ready', 'scheduled', 'published'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredClips.length === 0 ? (
        <div className="bg-[#11141B] border border-[#222733] rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-white">
            {clips.length === 0 ? 'Your library is empty' : 'No clips match this filter'}
          </p>
          <p className="text-xs text-[#94A3B8]">
            {clips.length === 0
              ? 'Discover a YouTube video, drop an MP4, or generate a Short from Trend Radar to populate your library.'
              : 'Try clearing your search query or switching status tabs.'}
          </p>
          {clips.length === 0 && (
            <button
              type="button"
              onClick={onGoToClipper}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors"
            >
              Create First Clip
            </button>
          )}
        </div>
      ) : (
        <div className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222733] text-[11px] font-medium text-[#94A3B8]">
                  <th className="py-3 px-6">Clip & Source</th>
                  <th className="py-3 px-4">Format & Style</th>
                  <th className="py-3 px-4 text-right">Duration</th>
                  <th className="py-3 px-4 text-right">Viral Score</th>
                  <th className="py-3 px-4 text-right">SEO Score</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F2B] text-xs">
                {filteredClips.map((clip) => {
                  const parent = projectMap.get(clip.projectId);
                  return (
                    <tr key={clip.id} className="hover:bg-[#090B0F]/60 transition-colors">
                      <td className="py-3.5 px-6 max-w-sm">
                        <div className="font-medium text-white truncate">{clip.title}</div>
                        <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {parent?.title || 'Source Project'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#CBD5E1] whitespace-nowrap">
                        {clip.aspectRatio} · {clip.captionStyle}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                        {Math.max(1, clip.endSec - clip.startSec)}s
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-400 whitespace-nowrap">
                        {clip.viralScore}/100
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                        {clip.seoScore}/100
                      </td>
                      <td className="py-3.5 px-4 capitalize text-[#94A3B8] whitespace-nowrap">
                        {clip.publishedUrl ? (
                          <a
                            href={clip.publishedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                          >
                            <span>Published</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          clip.status
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenClipInStudio(clip)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#FAFAFA] hover:bg-white text-[#090B0F] font-semibold transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            <span>Studio</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickExportClip(clip)}
                            className="p-1.5 rounded-md border border-[#222733] text-[#CBD5E1] hover:text-white transition-colors"
                            title="Export 1080p HD"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteClip(clip.id)}
                            className="p-1.5 rounded-md text-[#64748B] hover:text-rose-400 transition-colors"
                            title="Delete clip"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
