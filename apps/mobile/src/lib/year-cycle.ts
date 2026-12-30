import * as shared from '@peoplehub/shared/year-cycle';

/**
 * Year-cycle helpers with the start month required. The shared versions default it to the web's display setting
 * (January when unset), which the app never sets, so a forgotten argument must stay a type error here.
 */
export const MONTH_NAMES = shared.MONTH_NAMES;
export const cycleYearOf: (date: string, startMonth: number) => number = shared.cycleYearOf;
export const cycleRange: (year: number, startMonth: number) => { from: string; to: string } = shared.cycleRange;
export const cycleName: (startMonth: number) => string = shared.cycleName;
