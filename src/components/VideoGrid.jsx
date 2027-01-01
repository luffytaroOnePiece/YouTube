import React, { memo, useMemo, useState, useEffect, useRef, useCallback } from 'react';
import VideoCard from './VideoCard';

const EMPTY_ARRAY = [];
const INITIAL_BATCH = 48;
const LOAD_STEP = 48;

function VideoGrid({ videos, onVideoSelect, gridColumns, isLocal, favorites, onToggleFav, tags, onToggleTag, ratings, onSetRating }) {
  const listKey = useMemo(() => {
    if (!videos || videos.length === 0) return '0';
    return `${videos.length}:${videos[0]?.youtubeLinkID || ''}:${videos[videos.length - 1]?.youtubeLinkID || ''}`;
  }, [videos]);

  const [pagination, setPagination] = useState({ key: listKey, count: INITIAL_BATCH });
  const visibleCount = pagination.key === listKey ? pagination.count : INITIAL_BATCH;
  const sentinelRef = useRef(null);

  const totalCount = videos?.length || 0;
  const hasMore = visibleCount < totalCount;

  const loadMore = useCallback(() => {
    setPagination((prev) => {
      const current = prev.key === listKey ? prev.count : INITIAL_BATCH;
      return { key: listKey, count: Math.min(current + LOAD_STEP, totalCount) };
    });
  }, [listKey, totalCount]);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const visibleVideos = useMemo(
    () => (videos ? videos.slice(0, visibleCount) : EMPTY_ARRAY),
    [videos, visibleCount],
  );

  const favoritesSet = useMemo(() => new Set(favorites || []), [favorites]);

  const { tagsByVideoId, allTagNames } = useMemo(() => {
    const map = new Map();
    const entries = Object.entries(tags || {});
    const names = entries.map(([name]) => name).sort();
    for (const [name, ids] of entries) {
      if (!Array.isArray(ids)) continue;
      for (const id of ids) {
        const list = map.get(id);
        if (list) list.push(name);
        else map.set(id, [name]);
      }
    }
    return { tagsByVideoId: map, allTagNames: names };
  }, [tags]);

  const gridStyle = useMemo(
    () => (gridColumns ? { gridTemplateColumns: `repeat(${gridColumns}, 1fr)` } : undefined),
    [gridColumns],
  );

  if (!videos || videos.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state__icon">🎬</div>
        <h2 className="empty-state__title">No videos found</h2>
        <p className="empty-state__subtitle">
          Try adjusting your search or selecting a different category.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="video-grid" style={gridStyle}>
        {visibleVideos.map((video, index) => (
          <VideoCard
            key={video.youtubeLinkID}
            video={video}
            onClick={onVideoSelect}
            index={index % LOAD_STEP}
            isLocal={isLocal}
            isFav={favoritesSet.has(video.youtubeLinkID)}
            onToggleFav={onToggleFav}
            tags={tags}
            videoTags={tagsByVideoId.get(video.youtubeLinkID) || EMPTY_ARRAY}
            allTagNames={allTagNames}
            onToggleTag={onToggleTag}
            rating={ratings?.[video.youtubeLinkID] || 0}
            onSetRating={onSetRating}
          />
        ))}
      </div>
      {hasMore && (
        <div ref={sentinelRef} className="video-grid__load-more">
          <button type="button" className="video-grid__load-more-btn" onClick={loadMore}>
            Show more ({visibleVideos.length} of {totalCount})
          </button>
        </div>
      )}
    </>
  );
}

export default memo(VideoGrid);
