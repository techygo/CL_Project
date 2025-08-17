// AnalyzerShare.js

window.AnalyzerShare = window.AnalyzerShare || {};

// =================================================================================
// 1. 전역 변수 선언 (Global Variables)
// =================================================================================

AnalyzerShare.cognitiveLoadChartInstance = {}; // Chart.js 인스턴스 관리 객체 (캔버스 ID별)
AnalyzerShare.globalCognitiveLoadData = {
  labels: [],
  instantaneousLoadData: [],
  cumulativeLoadData: []
};

// =================================================================================
// 2. 핵심 기능 함수 (Core Logic Functions)
// =================================================================================

/**
 * 동영상 파일을 서버에 업로드합니다.
 * @param {File|FileList|Array<File>} files - 업로드할 파일
 * @returns {Promise<Object>} A promise that resolves with the upload response data.
 */
AnalyzerShare.uploadVideos = function(files) {
  console.log("uploadVideos function called.");

  // Check if user is logged in
  const token = getToken();
  if (!token) {
    alert("Please log in to upload a video.");
    return Promise.reject(new Error("User not logged in."));
  }

  const fileArr = Array.isArray(files) ? files : files instanceof FileList ? Array.from(files) : [files];

  if (!fileArr.length) {
    alert("업로드할 파일이 없습니다");
    return Promise.reject(new Error("No files selected for upload."));
  }

  const multi = fileArr.length > 1;
  const field = multi ? "files" : "file";
  const form = new FormData();
  fileArr.forEach(f => form.append(field, f));

  const url = multi ? "/api/videos/batch" : "/api/videos/upload";
  console.log(`Sending upload request to URL: ${url}`);

  const fetchOptions = { 
    method: "POST", 
    body: form,
    headers: {
      'Authorization': `Bearer ${token}`
    }
  };

  return fetch(url, fetchOptions)
    .then(res => {
      if (res.ok) {
        return res.json();
      }
      return res.text().then(text => {
        throw new Error(`${res.status} ${res.statusText}: ${text}`);
      });
    })
    .then(data => {
      console.log("업로드 성공:", data);
      const jobId = Array.isArray(data) ? (data.length > 0 ? data[0].jobId : null) : data.jobId;
      if (jobId) {
        SessionManager.saveJobId(jobId); // Use the new SessionManager
      }
      return data;
    })
    .catch(err => {
      console.error("Upload failed:", err);
      alert("업로드 실패: " + err.message);
      throw err;
    });
}

/**
 * 주기적으로 작업 상태를 폴링합니다.
 * @param {string} jobId - 분석 Job ID
 * @param {Function} onCompleted - 작업 완료 시 ���출될 콜백 함수
 * @param {Function} onFailed - 작업 실패 시 호출될 콜백 함수
 * @param {Function} onProgress - 작업 진행 중 호출될 콜백 함수 (선택 사항)
 */
AnalyzerShare.pollJobStatus = function(jobId, onCompleted, onFailed, onProgress = null) {
  const token = getToken();
  if (!token) {
    console.error("No token found for polling job status.");
    onFailed(jobId, "No token found.");
    return;
  }

  const statusDisplay = document.getElementById('jobStatusDisplay');
  if (statusDisplay) {
    statusDisplay.innerText = `Job ${jobId}: ANALYSIS_STARTED...`;
    statusDisplay.style.display = 'block';
  }

  const pollInterval = setInterval(async () => {
    try {
      const response = await fetch(`/api/jobs/${jobId}/status`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
            throw new Error(`Client error: ${response.status}`);
        }
        const errorData = await response.json().catch(() => ({ errorMessage: 'Failed to parse error response.' }));
        throw new Error(errorData.errorMessage || `Server error: ${response.status}`);
      }
      const job = await response.json();

      if (statusDisplay) {
        statusDisplay.innerText = `Job ${job.jobId}: ${job.status}`;
      }

      if (onProgress) {
        onProgress(job.status);
      }

      if (job.status === 'COMPLETED') {
        clearInterval(pollInterval);
        if (statusDisplay) statusDisplay.style.display = 'none';
        onCompleted(jobId);
      } else if (job.status === 'FAILED') {
        clearInterval(pollInterval);
        if (statusDisplay) statusDisplay.style.display = 'none';
        onFailed(jobId, job.errorMessage);
      }
    } catch (error) {
      console.error("Error polling job status:", error);
      clearInterval(pollInterval);
      if (statusDisplay) {
        statusDisplay.innerText = `Job ${jobId}: POLLING_FAILED - ${error.message}`;
      }
      onFailed(jobId, error.message);
    }
  }, 3000);
}

// =================================================================================
// 3. UI 렌더링 및 조작 함수 (UI Rendering & Manipulation)
// =================================================================================

/**
 * 로딩 상태를 표시합니다.
 * @param {string} elementId - 로딩 오버레이를 표시할 요소의 ID (예: 'dualGraphCanvas', 'zettelGraph')
 */
AnalyzerShare.showLoadingState = function(elementId) {
    const element = document.getElementById(elementId);
    if (element) {
        const container = element.closest('.graph-container, .graph-canvas-wrapper');
        if (container) {
            container.classList.add('blur-active');
            const overlay = container.querySelector('.graph-loading-overlay');
            if (overlay) {
                overlay.style.display = 'flex';
            }
        }
    }
}

/**
 * 로딩 상태를 숨깁니다.
 * @param {string} elementId - 로딩 오버레이를 숨길 요소의 ID (예: 'dualGraphCanvas', 'zettelGraph')
 */
AnalyzerShare.hideLoadingState = function(elementId) {
    const element = document.getElementById(elementId);
    if (element) {
        const container = element.closest('.graph-container, .graph-canvas-wrapper');
        if (container) {
            container.classList.remove('blur-active');
            const overlay = container.querySelector('.graph-loading-overlay');
            if (overlay) {
                overlay.style.display = 'none';
            }
        }
    }
}

/**
 * 인지 부하 그래프를 초기화하거나 다시 그립니다.
 * @param {string[]} labels - 그래프의 X축 레이블 (타임스탬프)
 * @param {number[]} loadData - 인지 부하 데이터 배열
 * @param {string} type - 'cumulative' 또는 'instantaneous'
 * @param {string} canvasId - 그래프를 그릴 캔버스 ID
 */
AnalyzerShare.initCognitiveLoadGraph = function(labels, loadData, type = 'cumulative', canvasId) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) {
    console.warn(`Canvas element with id '${canvasId}' not found.`);
    return null;
  }

  if (!labels || !labels.length || !loadData || !loadData.length) {
    console.warn('No data for cognitive load graph');
    return null;
  }

  if (AnalyzerShare.cognitiveLoadChartInstance[canvasId]) {
    AnalyzerShare.cognitiveLoadChartInstance[canvasId].destroy();
  }

  const chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{
        data: loadData,
        label: `${type === 'cumulative' ? 'Cumulative' : 'Instantaneous'} Cognitive Load`,
        borderColor: "#fff",
        borderWidth: 2,
        tension: 0.35,
        pointRadius: 0,
        fill: true,
        backgroundColor: "rgba(255,255,255,0.15)",
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: { ticks: { color: 'white' } }, y: { ticks: { color: 'white' } } },
      plugins: { legend: { display: true, labels: { color: 'white' } } },
      interaction: {
        mode: 'index',
        intersect: false
      },
      onClick: (event, elements) => {
        if (elements.length > 0) {
          const chartElement = elements[0];
          const index = chartElement.index;
          const timeLabel = labels[index];
          const timeParts = timeLabel.split(':');
          const seconds = (+timeParts[0]) * 60 + (+timeParts[1]);

          let videoPlayerElement = null;
          if (canvasId === 'dualGraphCanvasOriginal') {
            videoPlayerElement = document.querySelector('#originalVideoPlayer .video-player-element');
          } else if (canvasId === 'dualGraphCanvasEdited' || canvasId === 'cognitiveLoadModalCanvas') {
            videoPlayerElement = document.querySelector('#editedVideoPlayer .video-player-element');
          } else if (canvasId === 'dualGraphCanvas') {
            videoPlayerElement = document.querySelector('#videoPlayer .video-player-element');
          }

          if (videoPlayerElement) {
            videoPlayerElement.currentTime = seconds;
          }
        }
      }
    },
  });

  AnalyzerShare.cognitiveLoadChartInstance[canvasId] = chart;
  return chart;
}

/**
 * 표시할 인지 부하 데이터 유형(누적/순간)에 따라 그래프를 업데이트합니다.
 * @param {string} type - 'cumulative' 또는 'instantaneous'
 * @param {string} canvasId - 업데이트할 캔버스 ID
 * @param {object} sourceData - 그래프를 그릴 원본 데이터 (labels, instantaneousLoadData, cumulativeLoadData 포함)
 */
AnalyzerShare.updateCognitiveLoadGraph = function(type, canvasId, sourceData) {
  if (!sourceData) {
      console.warn(`No source data available for canvas ${canvasId}`);
      return;
  }

  const data = (type === 'instantaneous') ? sourceData.instantaneousLoadData : sourceData.cumulativeLoadData;
  AnalyzerShare.initCognitiveLoadGraph(sourceData.labels, data, type, canvasId);
}

/**
 * 누적/순간 인지 부하 버튼의 활성 상태를 설정합니다.
 * @param {HTMLElement} cumulativeBtn - 누적 버튼 요소
 * @param {HTMLElement} instantaneousBtn - 순간 버튼 요소
 * @param {string} activeType - 'cumulative' 또는 'instantaneous'
 */
AnalyzerShare.setActiveButton = function(cumulativeBtn, instantaneousBtn, activeType) {
  cumulativeBtn.classList.remove('active');
  instantaneousBtn.classList.remove('active');
  if (activeType === 'cumulative') {
    cumulativeBtn.classList.add('active');
  } else {
    instantaneousBtn.classList.add('active');
  }
}

/**
 * 비디오 플레이어 UI를 초기화하고 이벤트 리스너를 설정합니다.
 * @param {string} playerId - 초기화할 비디��� 플레이어의 컨테이너 ID
 */
AnalyzerShare.initializeVideoPlayer = function(playerId) {
  const playerContainer = document.getElementById(playerId);
  if (!playerContainer) return;

  const video = playerContainer.querySelector('.video-player-element');
  const playPauseBtn = playerContainer.querySelector('.play-pause-btn');
  const timeline = playerContainer.querySelector('.timeline');
  const progressBarFill = playerContainer.querySelector('.progress');
  const timeDisplay = playerContainer.querySelector('.time-display');
  const playIcon = playPauseBtn.querySelector('.play-icon');
  const pauseIcon = playPauseBtn.querySelector('.pause-icon');
  const volumeBtn = playerContainer.querySelector(".volume-btn");
  const volumeHighIcon = volumeBtn.querySelector(".volume-high-icon");
  const volumeMuteIcon = volumeBtn.querySelector(".volume-mute-icon");
  const volumeSlider = playerContainer.querySelector(".volume-slider");
  const fullscreenBtn = playerContainer.querySelector(".fullscreen-btn");

  playPauseBtn.addEventListener('click', () => {
    if (video.paused) video.play();
    else video.pause();
  });

  video.addEventListener('play', () => {
    if (playIcon) playIcon.style.display = 'none';
    if (pauseIcon) pauseIcon.style.display = 'block';
  });

  video.addEventListener('pause', () => {
    if (playIcon) playIcon.style.display = 'block';
    if (pauseIcon) pauseIcon.style.display = 'none';
  });

  video.addEventListener('timeupdate', () => {
    const progress = (video.currentTime / video.duration) * 100;
    progressBarFill.style.width = `${progress}%`;
    timeDisplay.textContent = `${AnalyzerShare.formatTime(video.currentTime)} / ${AnalyzerShare.formatTime(video.duration)}`;
  });

  timeline.addEventListener('click', (e) => {
    const timelineWidth = timeline.clientWidth;
    const clickX = e.offsetX;
    video.currentTime = (clickX / timelineWidth) * video.duration;
  });

  function toggleMute() {
    video.muted = !video.muted;
  }

  function updateVolumeIcon() {
    if (video.muted || video.volume === 0) {
      volumeHighIcon.style.display = "none";
      volumeMuteIcon.style.display = "block";
    } else {
      volumeHighIcon.style.display = "block";
      volumeMuteIcon.style.display = "none";
    }
  }

  function setVolume() {
    video.volume = volumeSlider.value;
    video.muted = video.volume === 0;
  }

  volumeBtn.addEventListener("click", toggleMute);
  volumeSlider.addEventListener("input", setVolume);
  video.addEventListener("volumechange", updateVolumeIcon);
  updateVolumeIcon();

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      playerContainer.requestFullscreen().catch(err => alert(`Error: ${err.message}`));
    } else {
      document.exitFullscreen();
    }
  }

  fullscreenBtn.addEventListener("click", toggleFullscreen);
}

// =================================================================================
// 4. 유틸리티 및 보조 함수 (Utility & Helper Functions)
// =================================================================================

AnalyzerShare.formatTime = function(timeInSeconds) {
    if (isNaN(timeInSeconds) || timeInSeconds < 0) return "00:00";
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

