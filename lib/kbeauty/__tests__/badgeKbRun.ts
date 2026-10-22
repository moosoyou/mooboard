import type { LaneRunRow } from "../shelfStore.supabase";

/**
 * kb_run as it stood on 21 Oct 2026, the US and Japan only, 15–21 Oct (every
 * list): read-only from the run log for the badge pilot spec (B6, health
 * mode B). The US banked Beauty and Facial skin care every day with no
 * refusal; Amazon Japan refused at least one board list every day.
 */
const ROWS: [captureDate: string, marketplace: string, node: string, status: string, error: string | null, capturedAt: string][] = [
  ["2026-10-15", "JP", "beauty", "ok", null, "2026-10-14T22:00:36.395981+00:00"],
  ["2026-10-15", "JP", "beauty/face", "error", "bot_check p1", "2026-10-14T22:01:02.616574+00:00"],
  ["2026-10-15", "JP", "beauty/makeup", "error", "bot_check p2", "2026-10-14T22:20:31.892846+00:00"],
  ["2026-10-15", "US", "beauty", "ok", null, "2026-10-14T22:00:06.1479+00:00"],
  ["2026-10-15", "US", "beauty/face", "ok", null, "2026-10-14T22:00:42.027405+00:00"],
  ["2026-10-15", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 52 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-14T22:20:38.642884+00:00"],
  ["2026-10-15", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 52 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-14T22:20:37.391085+00:00"],
  ["2026-10-16", "JP", "beauty", "error", "bot_check p1", "2026-10-15T22:00:24.43217+00:00"],
  ["2026-10-16", "JP", "beauty/face", "error", "bot_check p1", "2026-10-15T22:00:45.873685+00:00"],
  ["2026-10-16", "JP", "beauty/makeup", "error", "bot_check p2", "2026-10-15T22:20:31.888172+00:00"],
  ["2026-10-16", "US", "beauty", "ok", null, "2026-10-15T22:00:06.511538+00:00"],
  ["2026-10-16", "US", "beauty/face", "ok", null, "2026-10-15T22:00:28.945928+00:00"],
  ["2026-10-16", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 52 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-15T22:20:38.108038+00:00"],
  ["2026-10-16", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 52 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-15T22:20:37.623597+00:00"],
  ["2026-10-17", "JP", "beauty", "error", "bot_check p1", "2026-10-16T22:00:23.703254+00:00"],
  ["2026-10-17", "JP", "beauty/face", "error", "bot_check p1", "2026-10-16T22:00:44.892217+00:00"],
  ["2026-10-17", "JP", "beauty/makeup", "error", "bot_check p1", "2026-10-16T22:20:31.42739+00:00"],
  ["2026-10-17", "US", "beauty", "ok", null, "2026-10-16T22:00:06.839263+00:00"],
  ["2026-10-17", "US", "beauty/face", "ok", null, "2026-10-16T22:00:28.306618+00:00"],
  ["2026-10-17", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 49 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-16T22:20:36.315751+00:00"],
  ["2026-10-17", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 49 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-16T22:20:35.438958+00:00"],
  ["2026-10-18", "JP", "beauty", "error", "bot_check p1", "2026-10-17T22:00:21.27496+00:00"],
  ["2026-10-18", "JP", "beauty/face", "error", "bot_check p1", "2026-10-17T22:00:41.699665+00:00"],
  ["2026-10-18", "JP", "beauty/makeup", "error", "bot_check p1", "2026-10-17T22:20:30.991469+00:00"],
  ["2026-10-18", "US", "beauty", "ok", null, "2026-10-17T22:00:06.813272+00:00"],
  ["2026-10-18", "US", "beauty/face", "ok", null, "2026-10-17T22:00:25.29796+00:00"],
  ["2026-10-18", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 47 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-17T22:20:35.805344+00:00"],
  ["2026-10-18", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 47 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-17T22:20:34.459108+00:00"],
  ["2026-10-19", "JP", "beauty", "error", "bot_check p1", "2026-10-18T22:00:20.762171+00:00"],
  ["2026-10-19", "JP", "beauty/face", "error", "bot_check p2", "2026-10-18T22:00:43.100207+00:00"],
  ["2026-10-19", "JP", "beauty/makeup", "error", "bot_check p1", "2026-10-18T22:20:31.037485+00:00"],
  ["2026-10-19", "US", "beauty", "ok", null, "2026-10-18T22:00:06.537479+00:00"],
  ["2026-10-19", "US", "beauty/face", "ok", null, "2026-10-18T22:00:25.00068+00:00"],
  ["2026-10-19", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 42 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-18T22:20:36.552069+00:00"],
  ["2026-10-19", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 42 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-18T22:20:35.178447+00:00"],
  ["2026-10-20", "JP", "beauty", "ok", null, "2026-10-19T22:00:28.33349+00:00"],
  ["2026-10-20", "JP", "beauty/face", "error", "bot_check p2", "2026-10-19T22:00:48.694263+00:00"],
  ["2026-10-20", "JP", "beauty/makeup", "error", "bot_check p1", "2026-10-19T22:20:32.553679+00:00"],
  ["2026-10-20", "US", "beauty", "ok", null, "2026-10-19T22:00:06.87989+00:00"],
  ["2026-10-20", "US", "beauty/face", "ok", null, "2026-10-19T22:00:34.325793+00:00"],
  ["2026-10-20", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 41 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-19T22:20:38.532737+00:00"],
  ["2026-10-20", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 41 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-19T22:20:37.152236+00:00"],
  ["2026-10-21", "JP", "beauty", "ok", null, "2026-10-20T22:00:54.425233+00:00"],
  ["2026-10-21", "JP", "beauty/face", "ok", null, "2026-10-20T22:01:33.76623+00:00"],
  ["2026-10-21", "JP", "beauty/makeup", "error", "bot_check p1", "2026-10-20T22:20:39.129061+00:00"],
  ["2026-10-21", "US", "beauty", "ok", null, "2026-10-20T22:00:06.069965+00:00"],
  ["2026-10-21", "US", "beauty/face", "ok", null, "2026-10-20T22:01:02.014608+00:00"],
  ["2026-10-21", "US", "beauty/face-moisturisers", "error", "skipped: the 07:00 KST run banked 43 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-20T22:20:51.562008+00:00"],
  ["2026-10-21", "US", "beauty/face-treatments", "error", "skipped: the 07:00 KST run banked 43 of 70 Western lane-days over the last 7 days, under 90%", "2026-10-20T22:20:44.399785+00:00"],
];

export const KB_RUN_21_OCT: LaneRunRow[] = ROWS.map(([captureDate, marketplace, node, status, error, capturedAt]) => ({ captureDate, marketplace, node, status, error, capturedAt }));
