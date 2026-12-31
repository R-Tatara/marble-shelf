// 720p前後（約2Mbps以下）で最も良いmp4
export const pickMp4 = (m) =>
  (m.formats ?? []).filter((f) => f.container === 'mp4' && f.bitrate <= 2200000)
    .sort((a, b) => b.bitrate - a.bitrate)[0]?.url ?? m.url;
