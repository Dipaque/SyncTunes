import React, { useEffect, useRef, memo } from 'react';
import { HiOutlineSearch } from 'react-icons/hi';
import { TABS } from '../../utils/library.utils';

const LibraryHeader = memo(
  ({ activeTab, activeTabLabel, searchQuery, onSearchChange, onTabChange }) => {
    const tabButtonRefs = useRef({});

    // Auto-scroll active pill into view when switching tabs via swipe
    useEffect(() => {
      tabButtonRefs.current[activeTab]?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }, [activeTab]);

    return (
      <>
        <div className="flex flex-col gap-4 mb-6">
          <h1 className="text-xl font-bold">Your Library</h1>

          <div className="relative w-full max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <HiOutlineSearch className="text-gray-400" size={20} />
            </div>
            <input
              type="text"
              aria-label={`Search in ${activeTabLabel}`}
              placeholder={`Search in ${activeTabLabel}...`}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full bg-zinc-900 text-white text-sm rounded-lg focus:ring-zinc-700 focus:border-zinc-700 block pl-10 p-2.5 outline-none transition-colors"
            />
          </div>
        </div>

        <div
          data-no-tab-swipe="true"
          className="flex overflow-x-auto gap-3 mb-4 no-scrollbar pb-2"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              ref={(el) => {
                tabButtonRefs.current[tab.id] = el;
              }}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-white text-black'
                  : 'bg-zinc-800 text-gray-300 hover:bg-zinc-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </>
    );
  }
);
LibraryHeader.displayName = 'LibraryHeader';

export default LibraryHeader;