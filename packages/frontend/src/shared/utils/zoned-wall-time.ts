/**
 * Interpret a calendar date and HH:mm as wall-clock time in `timeZone`
 * and return the matching UTC instant. Matches the backend helper.
 */
export function zonedWallTimeToUtc(date: string, time: string, timeZone: string): Date {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!dateMatch || !timeMatch) {
        throw new Error(`Invalid wall time ${date} ${time}`);
    }
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
    let instant = wallAsUtc;
    for (let pass = 0; pass < 2; pass += 1) {
        instant = wallAsUtc - timeZoneOffsetMs(new Date(instant), timeZone);
    }
    return new Date(instant);
}

function timeZoneOffsetMs(instant: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).formatToParts(instant);
    const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
    let year = Number(read('year'));
    let month = Number(read('month'));
    let day = Number(read('day'));
    let hour = Number(read('hour'));
    if (hour === 24) {
        hour = 0;
        const rolled = new Date(Date.UTC(year, month - 1, day));
        rolled.setUTCDate(rolled.getUTCDate() + 1);
        year = rolled.getUTCFullYear();
        month = rolled.getUTCMonth() + 1;
        day = rolled.getUTCDate();
    }
    const wallAsUtc = Date.UTC(year, month - 1, day, hour, Number(read('minute')), Number(read('second')));
    return wallAsUtc - instant.getTime();
}
