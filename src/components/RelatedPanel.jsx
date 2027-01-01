import React, { useMemo } from 'react';

export default function RelatedPanel({ currentVideo, allVideos, onVideoSelect }) {
  const relatedVideos = useMemo(() => {
    if (!currentVideo || !allVideos) return [];

    const currentMs = currentVideo.date ? Date.parse(currentVideo.date) || 0 : 0;

    // Prioritize same type (e.g. Romance, Mass) across ALL categories
    const scored = allVideos
      .filter((v) => v.youtubeLinkID !== currentVideo.youtubeLinkID && v.group === currentVideo.group)
      .map((v) => ({
        video: v,
        typeRank: v.type === currentVideo.type ? 0 : 1,
        dateDiff: Math.abs((v.date ? Date.parse(v.date) || 0 : 0) - currentMs),
      }));

    scored.sort((a, b) => a.typeRank - b.typeRank || a.dateDiff - b.dateDiff);

    return scored.slice(0, 12).map((item) => item.video);
  }, [currentVideo, allVideos]);

  return (
    <div className="related-panel">
      <h3 className="related-panel__title">Related Videos</h3>
      <div className="related-panel__list">
        {relatedVideos.map(video => (
          <div 
            key={video.youtubeLinkID} 
            className="related-video-card"
            onClick={() => onVideoSelect(video)}
          >
            <div className="related-video-card__thumbnail">
              <img 
                src={`https://img.youtube.com/vi/${video.youtubeLinkID}/mqdefault.jpg`} 
                alt={video.title} 
                loading="lazy" 
              />
              {video.duration && (
                <span className="related-video-card__duration">{video.duration}</span>
              )}
            </div>
            <div className="related-video-card__info">
              <h4 className="related-video-card__title" title={video.title}>{video.title}</h4>
              <span className="related-video-card__type">{video.type}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
