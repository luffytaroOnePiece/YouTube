export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getSingerSlug(singer) {
  if (!singer) return '';
  if (singer.id) return String(singer.id);
  return slugify(singer.name);
}

export function matchesSingerSlug(singer, param) {
  if (!singer || !param) return false;
  const target = decodeURIComponent(String(param)).trim().toLowerCase();
  const id = singer.id ? String(singer.id).toLowerCase() : '';
  const nameSlug = slugify(singer.name);
  const rawName = (singer.name || '').trim().toLowerCase();

  return (
    (id && id === target) ||
    (id && slugify(id) === target) ||
    (nameSlug && nameSlug === target) ||
    (rawName && rawName === target)
  );
}

export function buildAppUrl(path = '/') {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${window.location.origin}${base}${normalizedPath}`;
}

export function mergeSingersData(singersData, rawSingersData) {
  const rawMap = new Map();
  const rawList = [];

  if (rawSingersData && typeof rawSingersData === 'object') {
    for (const [category, list] of Object.entries(rawSingersData)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const entry = { ...item, category };
        rawList.push(entry);
        if (item.id) rawMap.set(String(item.id), entry);
        if (item.name) rawMap.set(item.name.toLowerCase().trim(), entry);
      }
    }
  }

  const result = [];
  const seenKeys = new Set();

  if (singersData?.singers) {
    for (const [category, list] of Object.entries(singersData.singers)) {
      if (!Array.isArray(list)) continue;
      for (const s of list) {
        const raw =
          (s.id && rawMap.get(String(s.id))) ||
          (s.name && rawMap.get(s.name.toLowerCase().trim()));
        const customImage = raw?.customImage || s.customImage || null;
        const profileUrl = customImage || s.profileUrl || null;
        if (s.id) seenKeys.add(String(s.id));
        if (s.name) seenKeys.add(s.name.toLowerCase().trim());

        result.push({
          ...s,
          category: raw?.category || category,
          genre: raw?.Genre || s.genre || '',
          customImage,
          profileUrl,
        });
      }
    }
  }

  for (const raw of rawList) {
    const keyId = raw.id ? String(raw.id) : null;
    const keyName = raw.name ? raw.name.toLowerCase().trim() : null;
    if ((keyId && seenKeys.has(keyId)) || (keyName && seenKeys.has(keyName))) {
      continue;
    }
    result.push({
      id: raw.id || '',
      name: raw.name || '',
      genre: raw.Genre || '',
      category: raw.category || 'Other',
      customImage: raw.customImage || null,
      profileUrl: raw.customImage || null,
      biography: '',
      birthday: '',
      placeOfBirth: '',
      knownForDepartment: '',
      youtubePlaylistId: raw.YoutubePlaylistID || '',
      livePlaylistId: raw.LivePlaylistID || '',
      videos: [],
      liveVideos: [],
    });
  }

  return result;
}
