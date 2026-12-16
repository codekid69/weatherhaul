"""Federal rest rules for one driver hauling property (49 CFR 395.3), as they affect arrival times.

Covers the 30 minute break after 8 hours of driving and the 10 hours off after 11. The weekly
60 and 70 hour limits depend on hours already worked, which the app does not know.
"""

import math

HOUR = 3600
MAX_DRIVING = 11 * HOUR
TIME_OFF = 10 * HOUR
BREAK_AFTER = 8 * HOUR
BREAK = HOUR // 2


def with_rest(driving_seconds: float) -> float:
    """Time since departure once this much driving is done. A stop counts after it is over."""
    finished_shifts = max(0, math.ceil(driving_seconds / MAX_DRIVING) - 1)
    this_shift = driving_seconds - finished_shifts * MAX_DRIVING
    breaks = finished_shifts + (this_shift > BREAK_AFTER)
    return driving_seconds + finished_shifts * TIME_OFF + breaks * BREAK
