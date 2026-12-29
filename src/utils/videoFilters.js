export function filterVideosBySearch(videos, searchQuery, ratings = {}) {
  if (!searchQuery || !searchQuery.trim()) return videos;

  let q = searchQuery.toLowerCase().trim();
  let resFilter = null;
  let yearFilter = null;
  let monthFilter = null;
  let typeFilter = null;
  let ratingFilter = null;

  const resMatch = q.match(/res:(\S+)/);
  if (resMatch) {
    resFilter = resMatch[1];
    q = q.replace(resMatch[0], '').trim();
  }

  const yearMatch = q.match(/year:(\d{4})/);
  if (yearMatch) {
    yearFilter = parseInt(yearMatch[1], 10);
    q = q.replace(yearMatch[0], '').trim();
  }

  const monthMatch = q.match(/month:(\d{1,2})/);
  if (monthMatch) {
    monthFilter = parseInt(monthMatch[1], 10);
    q = q.replace(monthMatch[0], '').trim();
  }

  const typeMatch = q.match(/type:(\S+)/);
  if (typeMatch) {
    typeFilter = typeMatch[1];
    q = q.replace(typeMatch[0], '').trim();
  }

  const ratingMatch = q.match(/rating:(\d+)/);
  if (ratingMatch) {
    ratingFilter = parseInt(ratingMatch[1], 10);
    q = q.replace(ratingMatch[0], '').trim();
  }

  return videos.filter((v) => {
    if (resFilter && (!v.resolution || v.resolution.toLowerCase() !== resFilter)) {
      return false;
    }
    if (yearFilter) {
      if (!v.date) return false;
      const d = new Date(v.date);
      if (d.getFullYear() !== yearFilter) return false;
      if (monthFilter && d.getMonth() + 1 !== monthFilter) return false;
    }
    if (typeFilter && (!v.type || !v.type.toLowerCase().includes(typeFilter))) {
      return false;
    }
    if (ratingFilter) {
      const r = ratings[v.youtubeLinkID] || 0;
      if (r !== ratingFilter) return false;
    }
    if (q) {
      const combinedText = `${v.title || ''} ${v.type || ''}`.toLowerCase();
      if (!combinedText.includes(q)) return false;
    }
    return true;
  });
}

export function stripSearchPrefixes(searchQuery) {
  return (searchQuery || '')
    .toLowerCase()
    .replace(/res:\S+|year:\d{4}|month:\d{1,2}|type:\S+|rating:\d+/g, '')
    .trim();
}
