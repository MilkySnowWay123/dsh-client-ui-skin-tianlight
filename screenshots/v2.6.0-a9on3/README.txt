v2.6.0-a9on3 — zone-stats-prewarm 86-shot ON matrix (diagnostic)
================================================================
Only the zone pixel-stat prewarm was added. Perf: ms p50 4.1 / max 9.9, 83/86 <=8 ms; the
outlier was the component element-rect fallback sampling (compSampleMs 3.8). Kept as the
middle point of the §4 performance report. NOT the acceptance matrix; use a9on4/a9on5.
