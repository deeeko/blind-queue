    /// @dev Largest j in 0..J with j*R <= J*C, by binary long division: 9 steps instead of 256.
    ///      Uses no division by an encrypted number. With R = 0 every payout is 0 and j reads as J.
    function _findShare(euint64 R, euint64 C) internal returns (euint16 j, euint64 acc) {
        euint64 limit = FHE.shl(FHE.min(C, R), M); // J * min(C, R), so j can never pass J when R > 0
        acc = FHE.asEuint64(0);
        j = FHE.asEuint16(0);
        for (uint8 k = M + 1; k > 0; ) {
            unchecked {
                --k;
            }
            euint64 candidate = FHE.add(acc, FHE.shl(R, k));
            ebool fits = FHE.le(candidate, limit);
            acc = FHE.select(fits, candidate, acc);
            j = FHE.add(j, FHE.select(fits, FHE.asEuint16(uint16(1) << k), FHE.asEuint16(0)));
        }
        j = FHE.min(j, J);
    }
