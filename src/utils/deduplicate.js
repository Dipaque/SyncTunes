/**
 * Returns unique value based on specified id
 * 
 * @param {*} items 
 * @param {*} getKey 
 * @returns 
 */
const deduplicateItems = (items, getKey) => {
    const seen = new Set();
    return items.filter((item) => {
      const key = getKey(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  export default deduplicateItems