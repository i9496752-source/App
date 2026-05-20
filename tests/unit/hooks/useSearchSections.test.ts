import {renderHook} from '@testing-library/react-native';
// eslint-disable-next-line no-restricted-imports -- The mock needs the original Onyx module shape while replacing only useOnyx.
import type * as ReactNativeOnyx from 'react-native-onyx';
import useSearchSections from '@hooks/useSearchSections';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

const onyxData: Record<string, unknown> = {};
const liveOnyxData: Record<string, unknown> = {};

const mockUseOnyx = jest.fn((key: string, options?: {selector?: (value: unknown) => unknown}) => {
    const value = onyxData[key];
    const selectedValue = options?.selector ? options.selector(value as never) : value;
    return [selectedValue];
});

const mockOriginalUseOnyx = jest.fn((key: string, options?: {selector?: (value: unknown) => unknown}) => {
    const value = liveOnyxData[key];
    const selectedValue = options?.selector ? options.selector(value as never) : value;
    return [selectedValue];
});

jest.mock('@hooks/useOnyx', () => ({
    __esModule: true,
    default: (key: string, options?: {selector?: (value: unknown) => unknown}) => mockUseOnyx(key, options),
}));

jest.mock('react-native-onyx', () => {
    const actual = jest.requireActual<typeof ReactNativeOnyx>('react-native-onyx');

    return {
        __esModule: true,
        ...actual,
        default: {
            ...actual.default,
            connect: jest.fn(),
            connectWithoutView: jest.fn(),
            disconnect: jest.fn(),
        },
        useOnyx: (key: string, options?: {selector?: (value: unknown) => unknown}) => mockOriginalUseOnyx(key, options),
    };
});

jest.mock('@hooks/useLocalize', () => ({
    __esModule: true,
    default: () => ({
        localeCompare: (a: string, b: string) => a.localeCompare(b),
        formatPhoneNumber: (phone: string) => phone,
        translate: (key: string) => key,
    }),
}));

jest.mock('@hooks/useCurrentUserPersonalDetails', () => ({
    __esModule: true,
    default: () => ({accountID: 1, email: 'test@test.com'}),
}));

jest.mock('@hooks/useActionLoadingReportIDs', () => ({
    __esModule: true,
    default: () => new Set(),
}));

jest.mock('@hooks/useArchivedReportsIdSet', () => ({
    __esModule: true,
    default: () => new Set(),
}));

const mockGetSortedSections = jest.fn();
const mockGetSections = jest.fn();
jest.mock('@libs/SearchUIUtils', () => ({
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    getSortedSections: (...args: unknown[]) => mockGetSortedSections(...args),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    getSections: (...args: unknown[]) => mockGetSections(...args),
}));

describe('useSearchSections', () => {
    beforeEach(() => {
        for (const key of Object.keys(onyxData)) {
            delete onyxData[key];
        }
        for (const key of Object.keys(liveOnyxData)) {
            delete liveOnyxData[key];
        }
        mockUseOnyx.mockClear();
        mockOriginalUseOnyx.mockClear();
        mockGetSortedSections.mockReset();
        mockGetSortedSections.mockReturnValue([]);
        mockGetSections.mockReset();
        mockGetSections.mockReturnValue([[]]);
    });

    describe('report ID computation', () => {
        it('calls getSortedSections and returns results', () => {
            mockGetSortedSections.mockReturnValue([{reportID: '1'}, {reportID: '2'}]);
            mockGetSections.mockReturnValue([[{reportID: '1'}, {reportID: '2'}]]);
            onyxData[ONYXKEYS.REPORT_NAVIGATION_LAST_SEARCH_QUERY] = {
                queryJSON: {hash: '123', type: CONST.SEARCH.DATA_TYPES.EXPENSE_REPORT, status: CONST.SEARCH.STATUS.EXPENSE.ALL},
            };
            onyxData[`${ONYXKEYS.COLLECTION.SNAPSHOT}123`] = {
                data: {reports: {}},
                search: {isLoading: false},
            };

            const {result} = renderHook(() => useSearchSections());

            expect(mockGetSortedSections).toHaveBeenCalled();
            expect(result.current.allReports).toEqual(['1', '2']);
        });

        it('passes live personal details to getSections', () => {
            const accountID = '1';
            const livePersonalDetails = {[accountID]: {accountID: 1, displayName: 'Test User', avatar: 'https://example.com/avatar.png'}};
            liveOnyxData[ONYXKEYS.PERSONAL_DETAILS_LIST] = livePersonalDetails;
            onyxData[ONYXKEYS.REPORT_NAVIGATION_LAST_SEARCH_QUERY] = {
                queryJSON: {hash: '123', type: CONST.SEARCH.DATA_TYPES.EXPENSE_REPORT, status: CONST.SEARCH.STATUS.EXPENSE.ALL},
            };
            onyxData[`${ONYXKEYS.COLLECTION.SNAPSHOT}123`] = {
                data: {reports: {}},
                search: {isLoading: false},
            };

            renderHook(() => useSearchSections());

            expect(mockGetSections).toHaveBeenCalledWith(expect.objectContaining({onyxPersonalDetailsList: livePersonalDetails}));
        });

        it('filters out pending delete reports from results', () => {
            mockGetSortedSections.mockReturnValue([{reportID: '1'}, {reportID: '2'}, {reportID: '3'}]);
            mockGetSections.mockReturnValue([[{reportID: '1'}, {reportID: '2'}, {reportID: '3'}]]);
            onyxData[ONYXKEYS.REPORT_NAVIGATION_LAST_SEARCH_QUERY] = {
                queryJSON: {hash: '123', type: CONST.SEARCH.DATA_TYPES.EXPENSE_REPORT, status: CONST.SEARCH.STATUS.EXPENSE.ALL},
            };
            onyxData[`${ONYXKEYS.COLLECTION.SNAPSHOT}123`] = {
                data: {reports: {}},
                search: {isLoading: false},
            };
            onyxData[ONYXKEYS.COLLECTION.REPORT] = {
                [`${ONYXKEYS.COLLECTION.REPORT}2`]: {reportID: '2', pendingAction: CONST.RED_BRICK_ROAD_PENDING_ACTION.DELETE} as unknown as Report,
            };

            const {result} = renderHook(() => useSearchSections());

            expect(result.current.allReports).toEqual(['1', '3']);
        });

        it('returns empty allReports when search results are not yet loaded', () => {
            onyxData[ONYXKEYS.REPORT_NAVIGATION_LAST_SEARCH_QUERY] = {
                queryJSON: {hash: '123', type: CONST.SEARCH.DATA_TYPES.EXPENSE_REPORT, status: CONST.SEARCH.STATUS.EXPENSE.ALL},
            };
            // No snapshot data — simulates deep-link before search has run

            const {result} = renderHook(() => useSearchSections());

            expect(mockGetSortedSections).not.toHaveBeenCalled();
            expect(result.current.allReports).toEqual([]);
        });
    });
});
