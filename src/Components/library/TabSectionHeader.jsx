import React, { memo } from 'react';
import {
  HiOutlineSortAscending,
  HiOutlineSortDescending,
} from 'react-icons/hi';
import { getSortAriaLabel } from '../../utils/library.utils';

const TabSectionHeader = memo(
  ({ title, countLabel, sortOrder, onToggleSort, extraActions = null }) => {
    const sortLabel = getSortAriaLabel(sortOrder);

    return (
      <div className="flex items-center justify-between gap-4 mb-4 px-1">
        <div className="text-sm flex flex-col items-start gap-2 font-medium text-gray-400 px-1">
          <span className="text-lg text-white">{title}</span>
          {countLabel}
        </div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            aria-label={sortLabel}
            title={sortLabel}
            onClick={onToggleSort}
            className={`transition-colors ${
              sortOrder !== 'none'
                ? 'text-[#1ed760]'
                : 'text-white hover:text-[#1ed760]'
            }`}
          >
            {sortOrder === 'desc' ? (
              <HiOutlineSortDescending size={28} />
            ) : (
              <HiOutlineSortAscending size={28} />
            )}
          </button>
          {extraActions}
        </div>
      </div>
    );
  }
);
TabSectionHeader.displayName = 'TabSectionHeader';

export default TabSectionHeader;