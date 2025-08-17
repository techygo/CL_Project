// =================================================================================
// 1. 전역 변수 선언 (Global Variables)
// =================================================================================

let editStart = null; // 편집 시작 시간 저장
let latestThumbnailDataURL = null; // 마지막으로 캡처된 썸네일 데이터 URL
let currentPage = 0; // 편집 썸네일 목록의 현재 페이지
const pageSize = 9; // 페이지 당 썸네일 수
const editedSegments = []; // 편집된 영상 조각(segment)들의 배열
let dropArea, videoInput, editButtons; // DOM 요소 참조
let editedPlayerInitialized = false;
let currentJobId = null; // 원본 영상 분석 요청의 Job ID


// 현재 보고 있는 편집된 영상 조각의 인지 부하 데이터
let editedSegmentCognitiveLoadData = null;


// =================================================================================
// 2. 핵심 기능 함수 (Core Logic Functions)
// =================================================================================



/**
 * "MM:SS" 형식의 시간 문자열을 초 단위 숫자로 변환합니다.
 * @param {string} timeStr - 변환할 시간 문자열
 * @returns {number} - 초 단위 시간
 */
function parseTimeToSeconds(timeStr) {
    if (typeof timeStr !== 'string') return NaN;
    const parts = timeStr.split(':');
    if (parts.length !== 2) return NaN;
    const minutes = parseInt(parts[0], 10);
    const seconds = parseInt(parts[1], 10);
    if (isNaN(minutes) || isNaN(seconds)) return NaN;
    return minutes * 60 + seconds;
}

/**
 * 정렬된 배열에서 이진 탐색으로 target보다 크거나 같은 첫 번째 요소의 인덱스를 찾습니다. (lower_bound)
 * @param {number[]} sortedArr - 정렬된 숫자 배열
 * @param {number} target - 찾고자 하는 값
 * @returns {number} - target보다 크거나 같은 첫 번째 요소의 인덱스
 */
function findLowerBoundIndex(sortedArr, target) {
    let low = 0;
    let high = sortedArr.length;
    while (low < high) {
        const mid = Math.floor(low + (high - low) / 2);
        if (sortedArr[mid] < target) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return low;
}

/**
 * 정렬된 배열에서 이진 탐색으로 target보다 큰 첫 번째 요소의 인덱스를 찾습니다. (upper_bound)
 * @param {number[]} sortedArr - 정렬된 숫자 배열
 * @param {number} target - 찾고자 하는 값
 * @returns {number} - target보다 큰 첫 번째 요소의 인덱스
 */
function findUpperBoundIndex(sortedArr, target) {
    let low = 0;
    let high = sortedArr.length;
    while (low < high) {
        const mid = Math.floor(low + (high - low) / 2);
        if (sortedArr[mid] > target) {
            high = mid;
        } else {
            low = mid + 1;
        }
    }
    return low;
}


/**
 * Job ID를 사용해 원본 영상의 인지 부하 데이터를 서버에서 가져옵니다.
 * 데이터 로드 시 레이블을 초 단위로 변환하여 검색 효율을 높입니다.
 * @param {string} jobId - 분석 Job ID
 */
async function fetchCognitiveLoadData(jobId) {
  try {
    const response = await fetch(`/api/jobs/${jobId}/cognitive-load`);
    if (!response.ok) throw new Error(`CL fetch failed: ${response.statusText}`);
    const data = await response.json();

    // 레이블을 초 단위로 미리 변환하여 저장
    const labelsInSeconds = data.labels.map(parseTimeToSeconds);

    AnalyzerShare.globalCognitiveLoadData = {
        labels: data.labels,
        labelsInSeconds: labelsInSeconds, // 검색용 초 단위 레이블
        instantaneousLoadData: data.instantaneousLoadData,
        cumulativeLoadData: data.cumulativeLoadData
    };

    AnalyzerShare.initCognitiveLoadGraph(AnalyzerShare.globalCognitiveLoadData.labels, AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData, 'cumulative', 'dualGraphCanvasOriginal');
    AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal');
  } catch (err) {
    console.error("CL fetch error:", err);
    alert("Cognitive Load 데이터를 불러오지 못했습니다: " + err.message);
    AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal');
  }
}






// =================================================================================
// 3. UI 렌더링 및 조작 함수 (UI Rendering & Manipulation)
// =================================================================================





/**
 * 편집된 영상 썸네일 목록의 현재 페이지를 렌더링합니다.
 */
function renderPage() {
  const grid = document.getElementById("previewGrid");
  grid.innerHTML = ""; // 초기화

  const startIdx = currentPage * pageSize;
  const endIdx = Math.min(startIdx + pageSize, editedSegments.length);
  const pageItems = editedSegments.slice(startIdx, endIdx);

  pageItems.forEach((segment, index) => {
    const preview = document.createElement("div");
    preview.className = "preview";

    const img = document.createElement("img");
    img.src = segment.thumbnail;
    img.alt = `편집: ${segment.start.toFixed(1)}~${segment.end.toFixed(1)}`;
    preview.appendChild(img);

    const label = document.createElement("span");
    label.className = "label";
    label.innerText = `Edit ${startIdx + index + 1}`;
    preview.appendChild(label);

    // 클릭 시 독립적인 영상처럼 재생 및 UI 구성
    preview.addEventListener("click", () => {
      console.log("썸네일 클릭됨. 편집된 영상 재생 시도.");
      const originalVideo = document.querySelector("#originalVideoPlayer .video-player-element");
      const editedPlayerContainer = document.getElementById("editedPlayerContainer");
      const previewGrid = document.getElementById("previewGrid");
      const pager = document.getElementById("pager");
      const closeBtn = document.getElementById("closePlayer");

      if (!editedPlayerInitialized) {
        AnalyzerShare.initializeVideoPlayer('editedVideoPlayer');
        editedPlayerInitialized = true;
      }

      // UI 상태 변경
      editedPlayerContainer.style.display = "block";
      closeBtn.style.display = "block";
      previewGrid.style.display = "none";
      pager.style.display = "none";
      console.log(`editedPlayerContainer display: ${editedPlayerContainer.style.display}`);

      const editedVideoPlayer = document.getElementById("editedVideoPlayer");
      const editedVideo = editedVideoPlayer.querySelector('.video-player-element');
      const editedTimeline = editedVideoPlayer.querySelector('.timeline');

      // --- 올바른 타임라인 클릭을 위한 이벤트 핸들러 재정의 ---
      // 기존 이벤트 리스너를 제거하기 위해 요소를 복제하고 교체합니다.
      const newTimeline = editedTimeline.cloneNode(true);
      editedTimeline.parentNode.replaceChild(newTimeline, editedTimeline);

      newTimeline.addEventListener('click', (e) => {
        const timelineWidth = newTimeline.clientWidth;
        const clickX = e.offsetX;
        const segmentDuration = segment.end - segment.start;
        editedVideo.currentTime = segment.start + (clickX / timelineWidth) * segmentDuration;
      });

      const progressBarFill = newTimeline.querySelector('.progress'); // 교체된 타임라인 내부의 진행 바
      const timeDisplayEl = editedVideoPlayer.querySelector('.time-display');

      const segmentDuration = segment.end - segment.start;

      // --- 이벤트 핸들러 정리 및 재정의 ---
      const cleanupListeners = () => {
        if (editedVideo._timeUpdateHandler) {
          editedVideo.removeEventListener('timeupdate', editedVideo._timeUpdateHandler);
        }
        // 진행률 바 관련 요소가 제거되었으므로, 이 부분은 더 이상 필요 없음
        return null; 
      };

      cleanupListeners(); // newProgressSlider 변수는 더 이상 사용되지 않음

      const timeUpdateHandler = () => {
        const elapsedTime = editedVideo.currentTime - segment.start;
        if (editedVideo.currentTime >= segment.end) {
          editedVideo.pause();
          timeDisplayEl.textContent = `${AnalyzerShare.formatTime(segmentDuration)} / ${AnalyzerShare.formatTime(segmentDuration)}`; // 시간 표시 업데이트
          if (progressBarFill) progressBarFill.style.width = '100%'; // 채우기 100%로 설정
          console.log("편집된 영상 종료 지점 도달, 일시정지.");
        } else {
          timeDisplayEl.textContent = `${AnalyzerShare.formatTime(elapsedTime)} / ${AnalyzerShare.formatTime(segmentDuration)}`; // 시간 표시 업데이트
          const progressPercentage = (elapsedTime / segmentDuration) * 100;
          if (progressBarFill) progressBarFill.style.width = `${progressPercentage}%`; // 채우기 업데이트
        }
      };

      // --- 비디오 설정 및 재생 ---
      editedVideo.src = originalVideo.src;
      console.log(`editedVideo.src 설정됨: ${editedVideo.src}`);
      
      editedVideo.onloadedmetadata = () => {
        console.log("loadedmetadata 이벤트 발생.");
        timeDisplayEl.textContent = `00:00 / ${AnalyzerShare.formatTime(segmentDuration)}`; // 초기 시간 표시
        editedVideo.currentTime = segment.start;
        console.log(`비디오 현재 시간 설정됨: ${editedVideo.currentTime.toFixed(2)}`);
      };

      editedVideo.onseeked = () => {
        console.log("seeked 이벤트 발생. 재생 시도.");
        editedVideo.play().catch(err => {
          console.error("편집된 영상 자동 재생 실패:", err);
          alert("편집된 영상 자동 재생에 실패했습니다. 수동으로 재생해주세요.");
        });
        editedVideo.onseeked = null; // seeked 핸들러는 한 번만 필요
      };

      // --- 새 리스너 연결 ---
      editedVideo.addEventListener('timeupdate', timeUpdateHandler);
      editedVideo._timeUpdateHandler = timeUpdateHandler; // 다음 정리를 위해 저장

      editedVideo.load();
      console.log("editedVideo.load() 호출됨.");

      // --- 분석 데이터 처리 ---
      // 썸네일 클릭 시 실행될 분석 및 그래프 렌더링 함수
      const analyzeAndRenderSegment = async () => {
        AnalyzerShare.showLoadingState('dualGraphCanvasEdited');
        try {
          if (!currentJobId) {
            throw new Error("원본 영상 분석 Job ID가 없습니다. 먼저 원본 영상을 분석해주세요.");
          }

          const response = await fetch('/api/videos/analyze-segment', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${getToken()}` // Add Authorization header
            },
            body: JSON.stringify({
              jobId: currentJobId,
              start: segment.start,
              end: segment.end
            }),
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({ error: response.statusText }));
            throw new Error(`세그먼트 분석 실패: ${errorData.error || 'Unknown error'}`);
          }

          const segmentData = await response.json();

          if (segmentData && segmentData.labels && segmentData.labels.length > 0) {
            console.log("세그먼트 데이터 생성 성공.");
            editedSegmentCognitiveLoadData = segmentData; // 전역 변수 업데이트

            // 그래프 초기화 및 그리기
            AnalyzerShare.initCognitiveLoadGraph(
              editedSegmentCognitiveLoadData.labels,
              editedSegmentCognitiveLoadData.cumulativeLoadData,
              'cumulative',
              'dualGraphCanvasEdited'
            );

            // 버튼 상태 활성화
            const showCumulativeBtnEdited = document.getElementById("showCumulativeBtnEdited");
            const showInstantaneousBtnEdited = document.getElementById("showInstantaneousBtnEdited");
            AnalyzerShare.setActiveButton(showCumulativeBtnEdited, showInstantaneousBtnEdited, 'cumulative');

          } else {
            console.error("세그먼트 데이터 생성에 실패했거나 해당 범위에 데이터가 없습니다.");
            alert("해당 편집 구간에 대한 분석 데이터를 찾을 수 없습니다.");
            AnalyzerShare.initCognitiveLoadGraph([], [], 'cumulative', 'dualGraphCanvasEdited');
          }
        } catch (err) {
          console.error("Segment analysis or rendering error:", err);
          alert(err.message);
          AnalyzerShare.initCognitiveLoadGraph([], [], 'cumulative', 'dualGraphCanvasEdited'); // 오류 시 그래프 비움
        } finally {
          AnalyzerShare.hideLoadingState('dualGraphCanvasEdited');
        }
      };

      // 함수 호출
      analyzeAndRenderSegment();
    });

    grid.appendChild(preview);
  });

  updateDots();
}

/**
 * 새로운 편집 조각(segment)을 썸네일 패널에 추가합니다.
 * @param {object} segment - 추가할 세그먼트 정보
 */
function addThumbnailToPanel(segment) {
  editedSegments.push(segment);
  renderPage();
}

/**
 * 페이징 컨트롤의 점(dot)들을 업데이트합니다.
 */
function updateDots() {
  const dotContainer = document.querySelector(".pager-dots");
  const pager = document.getElementById("pager");

  dotContainer.innerHTML = "";

  let totalPages = Math.ceil(editedSegments.length / pageSize);
  if (editedSegments.length === 0) { // If no segments, show 1 page
    totalPages = 1;
    currentPage = 0; // Ensure current page is 0
  }

  if (pager) pager.style.display = "flex"; // Always show the pager

  for (let i = 0; i < totalPages; i++) {
    const dot = document.createElement("span");
    dot.className = "dot" + (i === currentPage ? " active" : "");
    dotContainer.appendChild(dot);
  }
}








// =================================================================================
// 4. 유틸리티 및 보조 함수 (Utility & Helper Functions)
// =================================================================================



/**
 * 비디오의 현재 프레임을 캡처하여 썸네일로 만듭니다.
 * @param {HTMLVideoElement} video - 캡처할 비디오 요소
 */
function captureThumbnail(video) {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  latestThumbnailDataURL = canvas.toDataURL("image/png");
}






// =================================================================================
// 5. 이벤트 핸들러 및 초기화 (Event Handlers & Initialization)
// =================================================================================

// --- Drag & Drop Handlers ---
function onDropHandler(e) {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && f.type.startsWith("video/")) {
    const originalVideo = document.querySelector('#originalVideoPlayer .video-player-element');
    originalVideo.src = URL.createObjectURL(f);
    originalVideo.load();
    originalVideo.play().catch(err => console.error("Autoplay failed:", err)); // 자동 재생 시도
    AnalyzerShare.showLoadingState('dualGraphCanvasOriginal'); // Show loading overlay for original graph
    AnalyzerShare.uploadVideos(f)
      .then(data => {
        let jobId = Array.isArray(data) ? (data.length > 0 ? data[0].jobId : null) : data.jobId;
        if (jobId) {
          currentJobId = jobId;
          alert("업로드 완료! 분석을 시작합니다. Job ID: " + jobId);
          AnalyzerShare.pollJobStatus(
            jobId,
            (completedJobId) => { // onCompleted 콜백
              alert(`Job ${completedJobId} finished successfully!`);
              fetchCognitiveLoadData(completedJobId);
              AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 성공 시 로딩 상태 숨김
            },
            (failedJobId, errorMessage) => { // onFailed 콜백
              alert(`Job ${failedJobId} failed: ${errorMessage}`);
              AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 실패 시 로딩 상태 숨김
            }
          );
        } else {
          alert("업로드에 성공했지만 Job ID를 찾지 못했습니다.");
          AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal');
        }
      })
      .catch(err => {
        // AnalyzerShare.uploadVideos에서 이미 alert와 console.error를 처리하므로 여기서는 추가 처리 불필요
        AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 업로드 실패 시 로딩 상태 숨김
      });
    if (editButtons) editButtons.style.display = "flex";
    const uploadHint = document.getElementById("uploadHint");
    if (uploadHint) uploadHint.style.display = "none";
    const videoContentWrapper = document.querySelector(".video-content-wrapper");
    if (videoContentWrapper) videoContentWrapper.style.display = "block";
    disableDropArea();
  }
}

function onClickHandler(e) {
    const originalVideoPlayer = document.getElementById('originalVideoPlayer');
    if (e.target === originalVideoPlayer || originalVideoPlayer.contains(e.target)) return;
    videoInput.click();
}

function onDragOverHandler(e) {
  e.preventDefault();
  dropArea.classList.add("dragover");
}

function onDragEnterHandler(e) {
  e.preventDefault();
  dropArea.classList.add("dragover");
}

function onDragLeaveHandler() {
  dropArea.classList.remove("dragover");
}

function disableDropArea() {
  dropArea.removeEventListener("click", onClickHandler);
  dropArea.removeEventListener("drop", onDropHandler);
  dropArea.removeEventListener("dragover", onDragOverHandler);
  dropArea.removeEventListener("dragenter", onDragEnterHandler);
  dropArea.removeEventListener("dragleave", onDragLeaveHandler);
  dropArea.classList.remove("dragover");
  dropArea.style.cursor = "default";
}

// --- DOMContentLoaded: 스크립트 진입점 ---
document.addEventListener("DOMContentLoaded", function () {
  // 전역 DOM 요소 초기화
  dropArea = document.getElementById("videoDrop");
  videoInput = document.getElementById("videoInput");
  editButtons = document.getElementById("editButtons");
  const closeBtn = document.getElementById("closePlayer");
  const originalVideo = document.querySelector('#originalVideoPlayer .video-player-element');

  // Check for a job ID from session storage on page load
  const jobId = SessionManager.getJobId();
  if (jobId) {
    currentJobId = jobId;
    fetch(`/api/videos/info/${jobId}`)
      .then(response => {
        if (!response.ok) throw new Error('Video not found');
        return response.json();
      })
      .then(job => {
        const fileExtension = job.fileName.slice(job.fileName.lastIndexOf('.'));
        const videoUrl = `/uploads/${job.jobId}${fileExtension}`;
        console.log(`Loading video from URL: ${videoUrl}`);

        originalVideo.src = videoUrl;
        originalVideo.load();

        // Correctly show the player and hide the prompt
        const uploadHint = document.getElementById("uploadHint");
        const videoContentWrapper = document.querySelector(".video-content-wrapper");
        if (uploadHint) uploadHint.style.display = "none";
        if (videoContentWrapper) videoContentWrapper.style.display = "block";
        if (editButtons) editButtons.style.display = "flex";
        disableDropArea();

        fetchCognitiveLoadData(jobId);
      })
      .catch(error => {
        console.error('Error loading video from Job ID:', error);
        SessionManager.clearJobId(); // Use the new session manager function
      });
  }

  // 비디오 플레이어 초기화
  AnalyzerShare.initializeVideoPlayer('originalVideoPlayer');

  // 편집 시작/종료 버튼 이벤트
  const startBtn = document.getElementById("startEditBtn");
  const endBtn = document.getElementById("endEditBtn");
  if (startBtn && endBtn && originalVideo) {
    startBtn.addEventListener("click", () => {
      if(editStart !== null) return;
      editStart = originalVideo.currentTime;
      captureThumbnail(originalVideo);
      console.log("편집 시작:", editStart.toFixed(2));
    });

    endBtn.addEventListener("click", () => {
      if (editStart === null) return alert("먼저 편집 시작을 눌러주세요.");
      const editEnd = originalVideo.currentTime;
      const segment = { start: editStart, end: editEnd, thumbnail: latestThumbnailDataURL };
      addThumbnailToPanel(segment);
      editStart = null;
    });
  }

  // 파일 입력(input) 변경 이벤트
  if (videoInput) {
    videoInput.addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (f && f.type.startsWith("video/")) {
        const originalVideo = document.querySelector('#originalVideoPlayer .video-player-element');
        originalVideo.src = URL.createObjectURL(f);
        originalVideo.load();
        originalVideo.play().catch(err => console.error("Autoplay failed:", err)); // 자동 재생 시도
    AnalyzerShare.showLoadingState('dualGraphCanvasOriginal'); // Show loading overlay for original graph
    AnalyzerShare.uploadVideos(f)
      .then(data => {
        let jobId = Array.isArray(data) ? (data.length > 0 ? data[0].jobId : null) : data.jobId;
        if (jobId) {
          currentJobId = jobId;
          alert("업로드 완료! 분석을 시작합니다. Job ID: " + jobId);
          AnalyzerShare.pollJobStatus(
            jobId,
            (completedJobId) => { // onCompleted 콜백
              alert(`Job ${completedJobId} finished successfully!`);
              fetchCognitiveLoadData(completedJobId);
              AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 성공 시 로딩 상태 숨김
            },
            (failedJobId, errorMessage) => { // onFailed 콜백
              alert(`Job ${failedJobId} failed: ${errorMessage}`);
              AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 실패 시 로딩 상태 숨김
            }
          );
        } else {
          alert("업로드에 성공했지만 Job ID를 찾지 못했습니다.");
          AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal');
        }
      })
      .catch(err => {
        // AnalyzerShare.uploadVideos에서 이미 alert와 console.error를 처리하므로 여기서는 추가 처리 불필요
        AnalyzerShare.hideLoadingState('dualGraphCanvasOriginal'); // 업로드 실패 시 로딩 상태 숨김
      });
        if (editButtons) editButtons.style.display = "flex";
        const uploadHint = document.getElementById("uploadHint");
        if (uploadHint) uploadHint.style.display = "none";
        const videoContentWrapper = document.querySelector(".video-content-wrapper");
        if (videoContentWrapper) videoContentWrapper.style.display = "block";
        disableDropArea();
      }
    });
  }

  // 그래프 종류 변경 버튼 이벤트
  const btnConfigs = [
    { cum: 'showCumulativeBtnOriginal', inst: 'showInstantaneousBtnOriginal', canvas: 'dualGraphCanvasOriginal' },
    { cum: 'showCumulativeBtnEdited', inst: 'showInstantaneousBtnEdited', canvas: 'dualGraphCanvasEdited' }
  ];

  btnConfigs.forEach(config => {
    const cumBtn = document.getElementById(config.cum);
    const instBtn = document.getElementById(config.inst);
    if (cumBtn && instBtn) {
      cumBtn.addEventListener('click', () => {
        AnalyzerShare.updateCognitiveLoadGraph('cumulative', config.canvas, config.canvas === 'dualGraphCanvasEdited' ? editedSegmentCognitiveLoadData : AnalyzerShare.globalCognitiveLoadData);
        AnalyzerShare.setActiveButton(cumBtn, instBtn, 'cumulative');
      });
      instBtn.addEventListener('click', () => {
        AnalyzerShare.updateCognitiveLoadGraph('instantaneous', config.canvas, config.canvas === 'dualGraphCanvasEdited' ? editedSegmentCognitiveLoadData : AnalyzerShare.globalCognitiveLoadData);
        AnalyzerShare.setActiveButton(cumBtn, instBtn, 'instantaneous');
      });
      AnalyzerShare.setActiveButton(cumBtn, instBtn, 'cumulative'); // 초기 상태
    }
  });

  // 편집된 영상 플레이어 닫기 버튼
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
        const editedPlayerContainer = document.getElementById("editedPlayerContainer");
        const previewGrid = document.getElementById("previewGrid");
        const pager = document.getElementById("pager");
        const editedVideo = document.querySelector('#editedVideoPlayer .video-player-element');

        editedVideo.pause();
        editedPlayerContainer.style.display = "none";
        previewGrid.style.display = "grid";
        pager.style.display = "flex";
        closeBtn.style.display = "none";
    });
  }
  
  // 페이저 버튼 이벤트
  document.querySelectorAll(".pager-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const isNext = btn.getAttribute("aria-label") === "Next";
        const totalPages = Math.ceil(editedSegments.length / pageSize);

        if (isNext && currentPage < totalPages - 1) {
            currentPage++;
            renderPage();
        } else if (!isNext && currentPage > 0) {
            currentPage--;
            renderPage();
        }
    });
  });

  // 드래그 앤 드롭 이벤트 리스너 등록
  if (dropArea) {
    dropArea.addEventListener("click", onClickHandler);
    dropArea.addEventListener("drop", onDropHandler);
    dropArea.addEventListener("dragover", onDragOverHandler);
    dropArea.addEventListener("dragenter", onDragEnterHandler);
    dropArea.addEventListener("dragleave", onDragLeaveHandler);
  }

  // 초기 페이지네이션 상태 설정
  updateDots();
});


