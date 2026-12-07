import numpy as np
SIM = dict(EFF_SD=13.3, EFF_CORR=0.18, POSS_SD=4.1, EFF_SD_NEW=15.3, EFF_CORR_NEW=0.0, POSS_SD_NEW=5.8, EARLY_MULT=1.12, EARLY_GAMES=8)
def simulate(ph, pa, poss, established=True, early=False, n=10000, rng=None, s=SIM):
    rng = rng or np.random.default_rng(7)
    eh = 100 * ph / poss; ea = 100 * pa / poss
    sd = s['EFF_SD'] if established else s['EFF_SD_NEW']
    rho = s['EFF_CORR'] if established else s['EFF_CORR_NEW']
    psd = s['POSS_SD'] if established else s['POSS_SD_NEW']
    if early: sd *= s['EARLY_MULT']
    z1 = rng.standard_normal(n); z2 = rho * z1 + np.sqrt(1 - rho ** 2) * rng.standard_normal(n)
    P = np.maximum(50, poss + psd * rng.standard_normal(n))
    H = np.round((eh + sd * z1) * P / 100); A = np.round((ea + sd * z2) * P / 100)
    tie = H == A; ot = np.zeros(n, int)
    for k in range(6):
        if not tie.any(): break
        m = tie.sum(); Po = P[tie] / 8; osd = sd * np.sqrt(8) * 0.6
        H[tie] += np.round((eh + osd * rng.standard_normal(m)) * Po / 100)
        A[tie] += np.round((ea + osd * rng.standard_normal(m)) * Po / 100)
        ot[tie] += 1
        tie = H == A
    if tie.any():
        flip = rng.random(tie.sum()) < 0.5
        H[np.where(tie)[0][flip]] += 1; A[np.where(tie)[0][~flip]] += 1
    return H, A, ot
