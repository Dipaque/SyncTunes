export default function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
  
    // Create (m + 1) x (n + 1) matrix
    const dp = Array.from({ length: m + 1 }, () =>
      new Array(n + 1).fill(0)
    );
  
    // Base cases: transforming to/from an empty string
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
  
    // Fill the matrix
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (a[i - 1] === b[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1]; // Match
        } else {
          dp[i][j] =
            1 +
            Math.min(
              dp[i - 1][j],     // Delete
              dp[i][j - 1],     // Insert
              dp[i - 1][j - 1]  // Substitute
            );
        }
      }
    }
  
    return dp[m][n];
  }