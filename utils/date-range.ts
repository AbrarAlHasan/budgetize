// "All time" is stored as a range wide enough to hold any record, so every query
// and screen that expects two dates keeps working
export const ALL_TIME_RANGE = {
  startDate: "1900-01-01",
  endDate: "2999-12-31",
};

export const isAllTime = (startDate?: string | null, endDate?: string | null) =>
  startDate === ALL_TIME_RANGE.startDate && endDate === ALL_TIME_RANGE.endDate;
