import React, { memo, useMemo } from 'react';
import VideoCard from './VideoCard';

const EMPTY_ARRAY = [];

function VideoGrid({ videos, onVideoSelect, gridColumns, isLocal, favorites, onToggleFav, tags, onToggleTag, ratings, onSetRating }) {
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
    <div className="video-grid" style={gridStyle}>
      {videos.map((video, index) => (
        <VideoCard
          key={video.youtubeLinkID}
          video={video}
          onClick={onVideoSelect}
          index={index}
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
  );
}

export default memo(VideoGrid);
