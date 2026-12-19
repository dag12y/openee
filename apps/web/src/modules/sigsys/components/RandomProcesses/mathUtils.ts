/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProcessParams, ProcessType, RealizationData, CorrelationMatrixData, CrossCorrelationData } from './types';

// Pseudo-random Gaussian using Box-Muller
export function randomGaussian(mean = 0, std = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * std;
}

// Uniform random in [min, max)
export function randomUniform(min = 0, max = 1): number {
  return min + Math.random() * (max - min);
}

// Generate ensemble realizations according to process type
export function generateProcessEnsemble(
  type: ProcessType,
  params: ProcessParams,
  seedTrigger: number
): RealizationData {
  // Use seedTrigger to ensure re-generation if requested
  const N = Math.min(params.numSteps, 250);
  const M = Math.min(params.numRealizations, 100);
  const T = params.duration;
  const dt = T / (N - 1);

  const timeVector: number[] = new Array(N);
  for (let i = 0; i < N; i++) {
    timeVector[i] = i * dt;
  }

  const realizations: number[][] = [];

  let analyticalMean: number[] | undefined;
  let analyticalVariance: number[] | undefined;

  switch (type) {
    case 'sinusoid': {
      // X(t) = A * cos(omega0 * t + Theta), Theta ~ U[-pi, pi]
      // WSS: Mean = 0, Var = A^2 / 2
      const omega0 = 2 * Math.PI * params.sinusoidFreq;
      const baseA = params.sinusoidAmp;
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill((baseA * baseA) / 2);

      for (let m = 0; m < M; m++) {
        const theta = randomUniform(-Math.PI, Math.PI);
        const A = params.sinusoidRandomAmp ? randomGaussian(baseA, baseA * 0.25) : baseA;
        const row = new Array(N);
        for (let i = 0; i < N; i++) {
          row[i] = A * Math.cos(omega0 * timeVector[i]! + theta);
        }
        realizations.push(row);
      }
      break;
    }

    case 'binary-wave': {
      // Random binary wave: pulses of duration Tb with random amplitudes +-A,
      // with a random start time offset t0 ~ U[0, Tb]
      const Tb = Math.max(0.2, params.bitPeriod);
      const A = params.bitAmp;
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(A * A);

      for (let m = 0; m < M; m++) {
        const t0 = randomUniform(0, Tb);
        const row = new Array(N);
        // Map from bit index to random bit
        const bitCache: { [key: number]: number } = {};
        for (let i = 0; i < N; i++) {
          const t = timeVector[i]!;
          const bitIndex = Math.floor((t - t0) / Tb);
          if (bitCache[bitIndex] === undefined) {
            bitCache[bitIndex] = Math.random() > 0.5 ? A : -A;
          }
          row[i] = bitCache[bitIndex];
        }
        realizations.push(row);
      }
      break;
    }

    case 'gaussian': {
      // Stationary Correlated Gaussian Process with RBF Kernel:
      // K(t1, t2) = sigma^2 * exp(-|t1 - t2|^2 / (2 * l^2))
      const sigma2 = params.gpVariance;
      const l = Math.max(0.1, params.gpLengthScale);
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(sigma2);

      // Cholesky decomposition of NxN covariance matrix
      const K: number[][] = Array.from({ length: N }, () => new Array(N).fill(0));
      for (let i = 0; i < N; i++) {
        for (let j = 0; j <= i; j++) {
          const diff = timeVector[i]! - timeVector[j]!;
          let val = sigma2 * Math.exp(-(diff * diff) / (2 * l * l));
          if (i === j) val += 1e-4; // Nugget for numerical stability
          K[i]![j] = val;
          K[j]![i] = val;
        }
      }

      // Compute L where K = L * L^T
      const L: number[][] = Array.from({ length: N }, () => new Array(N).fill(0));
      for (let i = 0; i < N; i++) {
        for (let j = 0; j <= i; j++) {
          let sum = 0;
          for (let k = 0; k < j; k++) {
            sum += L[i]![k]! * L[j]![k]!;
          }
          if (i === j) {
            const diagVal = K[i]![i]! - sum;
            L[i]![j] = Math.sqrt(Math.max(1e-8, diagVal));
          } else {
            L[i]![j] = (K[i]![j]! - sum) / L[j]![j]!;
          }
        }
      }

      // Generate realizations: X = L * z where z ~ N(0, I)
      for (let m = 0; m < M; m++) {
        const z = new Array(N);
        for (let i = 0; i < N; i++) z[i] = randomGaussian(0, 1);
        const row = new Array(N).fill(0);
        for (let i = 0; i < N; i++) {
          let s = 0;
          for (let j = 0; j <= i; j++) {
            s += L[i]![j]! * z[j];
          }
          row[i] = s;
        }
        realizations.push(row);
      }
      break;
    }

    case 'white-noise': {
      // Gaussian White Noise
      const sigma2 = params.whiteNoiseVariance;
      const sigma = Math.sqrt(sigma2);
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(sigma2);

      for (let m = 0; m < M; m++) {
        const row = new Array(N);
        for (let i = 0; i < N; i++) {
          row[i] = randomGaussian(0, sigma);
        }
        realizations.push(row);
      }
      break;
    }

    case 'wiener': {
      // Wiener process (Brownian Motion with drift):
      // W(0) = 0, W(t) - W(s) ~ N(mu*(t-s), sigma^2*(t-s))
      // Non-stationary: Var(W(t)) = sigma^2 * t
      const mu = params.wienerDrift;
      const sigma = params.wienerDiffusion;
      analyticalMean = timeVector.map((t) => mu * t);
      analyticalVariance = timeVector.map((t) => sigma * sigma * t);

      for (let m = 0; m < M; m++) {
        const row = new Array(N);
        row[0] = 0;
        let current = 0;
        for (let i = 1; i < N; i++) {
          const stepDt = timeVector[i]! - timeVector[i - 1]!;
          current += mu * stepDt + sigma * Math.sqrt(stepDt) * randomGaussian(0, 1);
          row[i] = current;
        }
        realizations.push(row);
      }
      break;
    }

    case 'poisson-shot': {
      // Poisson Process & Shot Noise:
      // Arrivals at rate lambda. Shot noise: X(t) = sum_k h(t - t_k) with h(t) = exp(-t/tau)
      const lambda = params.poissonRate;
      const tau = Math.max(0.05, params.shotDecay);
      const meanShot = lambda * tau;
      const varShot = (lambda * tau) / 2; // Campbell's theorem for h(t)=e^{-t/tau}: Var = lambda * int h^2(t) dt = lambda * tau / 2
      analyticalMean = new Array(N).fill(meanShot);
      analyticalVariance = new Array(N).fill(varShot);

      for (let m = 0; m < M; m++) {
        // Generate Poisson event arrival times over [-3*tau, T] to ensure steady state
        const arrivalTimes: number[] = [];
        let curTime = -3 * tau;
        while (curTime < T) {
          const interArrival = -Math.log(1 - Math.random()) / lambda;
          curTime += interArrival;
          if (curTime < T) {
            arrivalTimes.push(curTime);
          }
        }

        const row = new Array(N).fill(0);
        for (let i = 0; i < N; i++) {
          const t = timeVector[i]!;
          let val = 0;
          for (let k = 0; k < arrivalTimes.length; k++) {
            const tk = arrivalTimes[k]!;
            if (t >= tk) {
              val += Math.exp(-(t - tk) / tau);
            }
          }
          row[i] = val;
        }
        realizations.push(row);
      }
      break;
    }

    case 'markov': {
      // 2 or 3 state Markov Chain
      // Let states be values -1, 0, +1 or 0, 1, 2
      const p01 = Math.max(0.01, Math.min(0.99, params.markovP01));
      const p10 = Math.max(0.01, Math.min(0.99, params.markovP10));
      // Steady state for 2-state: pi0 = p10 / (p01 + p10), pi1 = p01 / (p01 + p10)
      const pi0 = p10 / (p01 + p10);
      const pi1 = p01 / (p01 + p10);
      // Map state 0 -> -1, state 1 -> +1
      const meanVal = pi0 * -1 + pi1 * 1;
      const varVal = pi0 * Math.pow(-1 - meanVal, 2) + pi1 * Math.pow(1 - meanVal, 2);
      analyticalMean = new Array(N).fill(meanVal);
      analyticalVariance = new Array(N).fill(varVal);

      for (let m = 0; m < M; m++) {
        const row = new Array(N);
        // Initial state from stationary distribution
        let state = Math.random() < pi0 ? 0 : 1;
        row[0] = state === 0 ? -1 : 1;

        for (let i = 1; i < N; i++) {
          if (state === 0) {
            if (Math.random() < p01) state = 1;
          } else {
            if (Math.random() < p10) state = 0;
          }
          row[i] = state === 0 ? -1 : 1;
        }
        realizations.push(row);
      }
      break;
    }

    case 'arma': {
      // Discrete-time AR(1), MA(1), or ARMA(1,1)
      const phi1 = params.arPhi1;
      const theta1 = params.maTheta1;
      const armaType = params.armaType;

      // Variance theoretical for AR(1): sigma_e^2 / (1 - phi^2)
      const sigma_e = 1.0;
      let theoVar = sigma_e;
      if (armaType === 'ar1') {
        theoVar = Math.abs(phi1) < 1 ? (sigma_e * sigma_e) / (1 - phi1 * phi1) : 1;
      } else if (armaType === 'ma1') {
        theoVar = (1 + theta1 * theta1) * sigma_e * sigma_e;
      } else {
        // ARMA(1,1): Var = sigma_e^2 * (1 + 2*phi*theta + theta^2) / (1 - phi^2)
        theoVar =
          Math.abs(phi1) < 1
            ? (sigma_e * sigma_e * (1 + 2 * phi1 * theta1 + theta1 * theta1)) / (1 - phi1 * phi1)
            : 1;
      }
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(theoVar);

      for (let m = 0; m < M; m++) {
        const row = new Array(N);
        // Burn-in steps to reach stationarity
        const burnIn = 50;
        const totalSteps = N + burnIn;
        const xBuf = new Array(totalSteps).fill(0);
        const epsBuf = new Array(totalSteps);
        for (let i = 0; i < totalSteps; i++) {
          epsBuf[i] = randomGaussian(0, sigma_e);
        }

        for (let i = 1; i < totalSteps; i++) {
          if (armaType === 'ar1') {
            xBuf[i] = phi1 * xBuf[i - 1] + epsBuf[i];
          } else if (armaType === 'ma1') {
            xBuf[i] = epsBuf[i] + theta1 * epsBuf[i - 1];
          } else {
            xBuf[i] = phi1 * xBuf[i - 1] + epsBuf[i] + theta1 * epsBuf[i - 1];
          }
        }

        for (let i = 0; i < N; i++) {
          row[i] = xBuf[i + burnIn];
        }
        realizations.push(row);
      }
      break;
    }

    case 'cyclostationary': {
      // Example of Cyclostationary process:
      // X(t) = a * cos(2*pi*f_c*t) + W(t) where a ~ N(0, 1) and f_c = 1.5 Hz
      // Mean is 0, but variance is Var(X(t)) = cos^2(2*pi*f_c*t) + sigma_w^2 (PERIODIC in time!)
      const fc = 1.0;
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = timeVector.map((t) => {
        const c = Math.cos(2 * Math.PI * fc * t);
        return c * c + 0.1;
      });

      for (let m = 0; m < M; m++) {
        const a = randomGaussian(0, 1);
        const row = new Array(N);
        for (let i = 0; i < N; i++) {
          row[i] = a * Math.cos(2 * Math.PI * fc * timeVector[i]!) + randomGaussian(0, Math.sqrt(0.1));
        }
        realizations.push(row);
      }
      break;
    }

    case 'non-ergodic-dc': {
      // Counterexample of WSS process that is NOT ergodic:
      // X(t) = A where A ~ N(0, 1) constant for each realization!
      // Ensemble mean = 0, Var = 1.
      // But for any single realization m, time average is A_m != 0!
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(1.0);

      for (let m = 0; m < M; m++) {
        const A = randomGaussian(0, 1);
        const row = new Array(N);
        for (let i = 0; i < N; i++) {
          row[i] = A;
        }
        realizations.push(row);
      }
      break;
    }

    default: {
      analyticalMean = new Array(N).fill(0);
      analyticalVariance = new Array(N).fill(1);
      for (let m = 0; m < M; m++) {
        realizations.push(new Array(N).fill(0));
      }
      break;
    }
  }

  // Compute empirical ensemble mean and variance across realizations
  const meanFunction = new Array(N).fill(0);
  const varianceFunction = new Array(N).fill(0);

  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let m = 0; m < M; m++) {
      sum += realizations[m]![i]!;
    }
    const mu = sum / M;
    meanFunction[i] = mu;

    let varSum = 0;
    for (let m = 0; m < M; m++) {
      const diff = realizations[m]![i]! - mu;
      varSum += diff * diff;
    }
    varianceFunction[i] = M > 1 ? varSum / (M - 1) : 0;
  }

  return {
    timeVector,
    realizations,
    meanFunction,
    varianceFunction,
    analyticalMean,
    analyticalVariance,
  };
}

// Compute 2D Autocorrelation R_X(t1, t2) and 1D R_X(tau)
export function computeCorrelationMatrix(data: RealizationData): CorrelationMatrixData {
  const { timeVector, realizations, meanFunction, varianceFunction } = data;
  const N = timeVector.length;
  const M = realizations.length;

  // Subsample if N is too large for fast 2D matrix rendering
  const step = N > 60 ? Math.ceil(N / 50) : 1;
  const subIdxs: number[] = [];
  for (let i = 0; i < N; i += step) {
    subIdxs.push(i);
  }
  const nSub = subIdxs.length;
  const subTime = subIdxs.map((i) => timeVector[i]!);

  const R: number[][] = Array.from({ length: nSub }, () => new Array(nSub).fill(0));
  const C: number[][] = Array.from({ length: nSub }, () => new Array(nSub).fill(0));
  const rho: number[][] = Array.from({ length: nSub }, () => new Array(nSub).fill(0));

  for (let i = 0; i < nSub; i++) {
    const idx1 = subIdxs[i]!;
    const mu1 = meanFunction[idx1]!;
    const var1 = Math.max(1e-6, varianceFunction[idx1]!);

    for (let j = 0; j < nSub; j++) {
      const idx2 = subIdxs[j]!;
      const mu2 = meanFunction[idx2]!;
      const var2 = Math.max(1e-6, varianceFunction[idx2]!);

      let sumR = 0;
      for (let m = 0; m < M; m++) {
        sumR += realizations[m]![idx1]! * realizations[m]![idx2]!;
      }
      const rVal = sumR / M;
      const cVal = rVal - mu1 * mu2;
      const rhoVal = cVal / Math.sqrt(var1 * var2);

      R[i]![j] = rVal;
      C[i]![j] = cVal;
      rho[i]![j] = Math.max(-1, Math.min(1, rhoVal));
    }
  }

  // 1D stationary R_X(tau) estimated by averaging over all pairs with lag k
  const maxLag = Math.floor(N / 2);
  const tauVector: number[] = [];
  const R_tau: number[] = [];
  const dt = timeVector[1]! - timeVector[0]!;

  // From -maxLag to +maxLag
  for (let k = -maxLag; k <= maxLag; k++) {
    tauVector.push(k * dt);
    let pairCount = 0;
    let sumVal = 0;

    for (let i = 0; i < N; i++) {
      const j = i + k;
      if (j >= 0 && j < N) {
        for (let m = 0; m < M; m++) {
          sumVal += realizations[m]![i]! * realizations[m]![j]!;
        }
        pairCount += M;
      }
    }
    R_tau.push(pairCount > 0 ? sumVal / pairCount : 0);
  }

  return {
    timeVector: subTime,
    R,
    C,
    rho,
    tauVector,
    R_tau,
  };
}

// Compute cross-correlation with coupled system Y(t) = a*X(t - delay) + noise
export function computeCrossCorrelation(
  data: RealizationData,
  delaySeconds = 1.0,
  couplingGain = 0.8,
  noiseLevel = 0.2
): CrossCorrelationData {
  const { timeVector, realizations } = data;
  const N = timeVector.length;
  const M = realizations.length;
  const dt = timeVector[1]! - timeVector[0]!;
  const delaySteps = Math.round(delaySeconds / dt);

  // Synthesize Y realizations: Y[n] = gain * X[n - delaySteps] + noise
  const yRealizations: number[][] = [];
  for (let m = 0; m < M; m++) {
    const yRow = new Array(N);
    for (let i = 0; i < N; i++) {
      const srcIdx = i - delaySteps;
      const xVal = srcIdx >= 0 && srcIdx < N ? realizations[m]![srcIdx]! : 0;
      yRow[i] = couplingGain * xVal! + randomGaussian(0, noiseLevel);
    }
    yRealizations.push(yRow);
  }

  const maxLag = Math.floor(N / 2);
  const tauVector: number[] = [];
  const R_xy: number[] = [];
  const C_xy: number[] = [];
  const rho_xy: number[] = [];

  // Compute means of X and Y
  let meanX = 0;
  let meanY = 0;
  let varX = 0;
  let varY = 0;
  let totalPts = N * M;
  for (let m = 0; m < M; m++) {
    for (let i = 0; i < N; i++) {
      meanX += realizations[m]![i]!;
      meanY += yRealizations[m]![i]!;
    }
  }
  meanX /= totalPts;
  meanY /= totalPts;

  for (let m = 0; m < M; m++) {
    for (let i = 0; i < N; i++) {
      varX += Math.pow(realizations[m]![i]! - meanX, 2);
      varY += Math.pow(yRealizations[m]![i]! - meanY, 2);
    }
  }
  varX = Math.max(1e-6, varX / totalPts);
  varY = Math.max(1e-6, varY / totalPts);
  const stdProd = Math.sqrt(varX * varY);

  for (let k = -maxLag; k <= maxLag; k++) {
    tauVector.push(k * dt);
    let pairCount = 0;
    let sumVal = 0;

    for (let i = 0; i < N; i++) {
      const j = i + k;
      if (j >= 0 && j < N) {
        for (let m = 0; m < M; m++) {
          sumVal += realizations[m]![i]! * yRealizations[m]![j]!;
        }
        pairCount += M;
      }
    }
    const rVal = pairCount > 0 ? sumVal / pairCount : 0;
    const cVal = rVal - meanX * meanY;
    const rhoVal = cVal / stdProd;

    R_xy.push(rVal);
    C_xy.push(cVal);
    rho_xy.push(Math.max(-1, Math.min(1, rhoVal)));
  }

  return {
    tauVector,
    R_xy,
    C_xy,
    rho_xy,
  };
}

// Check positive semi-definiteness of a candidate correlation matrix
export function checkPositiveSemiDefinite(candidateFn: (tau: number) => number, testSize = 8, dt = 0.5): {
  isPSD: boolean;
  eigenvalues: number[];
  matrix: number[][];
  lags: number[];
} {
  const K: number[][] = Array.from({ length: testSize }, () => new Array(testSize).fill(0));
  const lags: number[] = [];
  for (let i = 0; i < testSize; i++) lags.push(i * dt);

  for (let i = 0; i < testSize; i++) {
    for (let j = 0; j < testSize; j++) {
      const tau = (i - j) * dt;
      K[i]![j] = candidateFn(tau);
    }
  }

  // QR algorithm or Jacobi iteration for symmetric matrix eigenvalues
  const eig = computeSymmetricEigenvalues(K);
  const isPSD = eig.every((val) => val >= -1e-4);

  return {
    isPSD,
    eigenvalues: eig.sort((a, b) => b - a),
    matrix: K,
    lags,
  };
}

// Jacobi eigenvalue algorithm for symmetric matrix
function computeSymmetricEigenvalues(mat: number[][]): number[] {
  const n = mat.length;
  const A = mat.map((row) => [...row]);
  const maxIter = 100;
  const eps = 1e-7;

  for (let iter = 0; iter < maxIter; iter++) {
    // Find largest off-diagonal element
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(A[i]![j]!) > maxOff) {
          maxOff = Math.abs(A[i]![j]!);
          p = i;
          q = j;
        }
      }
    }

    if (maxOff < eps) break;

    const app = A[p]![p]!;
    const aqq = A[q]![q]!;
    const apq = A[p]![q]!;
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    // Rotate
    for (let i = 0; i < n; i++) {
      if (i !== p && i !== q) {
        const aip = A[i]![p]!;
        const aiq = A[i]![q]!;
        A[i]![p] = c * aip - s * aiq;
        A[p]![i] = A[i]![p]!;
        A[i]![q] = s * aip + c * aiq;
        A[q]![i] = A[i]![q]!;
      }
    }

    A[p]![p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    A[q]![q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    A[p]![q] = 0;
    A[q]![p] = 0;
  }

  const eigenvalues: number[] = [];
  for (let i = 0; i < n; i++) {
    eigenvalues.push(A[i]![i]!);
  }
  return eigenvalues;
}

// Steady state solver for Markov Transition Matrix: pi * P = pi and sum(pi) = 1
export function computeMarkovSteadyState(P: number[][]): number[] {
  const n = P.length;
  // Use power iteration: pi_{k+1} = pi_k * P
  let pi = new Array(n).fill(1 / n);
  for (let iter = 0; iter < 100; iter++) {
    const nextPi = new Array(n).fill(0);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        nextPi[j] += pi[i] * P[i]![j]!;
      }
    }
    // Normalize
    const sum = nextPi.reduce((a, b) => a + b, 0);
    pi = nextPi.map((x) => x / sum);
  }
  return pi;
}
