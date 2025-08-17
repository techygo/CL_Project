// VidAnalyzer.js
//
// This file is responsible for handling the client-side logic for the video analysis page.
// It manages video uploads, displays the D3.js-based keyword network graph,
// and renders Chart.js-based cognitive load graphs (both instantaneous and cumulative).
// It also includes functionality for polling the analysis job status from the backend.


// Global variables for Chart.js instance and cognitive load data




// --- D3 Network Graph V2 (Dynamic & Complex) ---

/**
 * Initializes and renders the D3.js force-directed graph for the keyword network.
 * This graph visualizes the relationships between keywords extracted from the video transcript.
 *
 * @param {Array<Object>} nodes - An array of node objects, each with properties like id, label, group, and value.
 * @param {Array<Object>} links - An array of link objects, each with source, target, and value.
 * @param {string} targetElementId - The ID of the DOM element to render the graph into.
 */
function initZettelGraphD3(nodes, links, targetElementId) {
  const zettelDiv = document.getElementById(targetElementId);
  if (!zettelDiv) return;

  globalGraphData = { nodes, links }; // Store for reuse

  const { width, height } = zettelDiv.getBoundingClientRect();
  d3.select(`#${targetElementId} svg`).remove(); // Clear any existing SVG if re-rendered
  const svg = d3.select(`#${targetElementId}`)
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", `0 0 ${width || 400} ${height || 300}`);

  if (!nodes || !nodes.length || !links || !links.length) {
    console.warn("No nodes or links data for D3 graph.");
    return;
  }



  // --- 1) Scales ---
  // Defines color, radius, and link width scales based on node/link properties.
  const color = d3.scaleOrdinal(d3.schemeCategory10);
  const rScale = d3.scaleLinear().domain(d3.extent(nodes, d => d.value || 1)).range([8, 24]);
  const linkWidthScale = d3.scaleLinear().domain(d3.extent(links, d => d.value || 1)).range([1, 5]);



  // --- 2) Simulation ---
  // Configures the force-directed graph simulation for node positioning.
  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id(d => d.id).distance(d => 150 - (d.value || 1) * 10))
    .force("charge", d3.forceManyBody().strength(-400))
    .force("center", d3.forceCenter((width || 400) / 2, (height || 300) / 2))
    .force("collide", d3.forceCollide().radius(d => rScale(d.value || 1) + 5));



  // --- 2.5) Zoom & Pan ---
  // Enables interactive zooming and panning functionality for the graph.
  const g = svg.append("g");
  const zoom = d3.zoom().scaleExtent([0.1, 8]).on("zoom", (event) => {
    g.attr("transform", event.transform);
  });
  svg.call(zoom);



  // --- 3) Links ---
  // Renders the links (edges) between nodes in the graph.
  const link = g.append("g")
    .attr("stroke-opacity", 0.6)
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("stroke", "#999")
    .attr("stroke-width", d => linkWidthScale(d.value || 1));



  // --- 4) Nodes (circle + text in one <g>) ---
  // Renders the nodes (circles and text labels) in the graph.
  const node = g.append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .call(drag(sim));

  node.append("circle")
    .attr("r", d => rScale(d.value || 1))
    .attr("fill", d => color(d.group))
    .attr("stroke", "#fff")
    .attr("stroke-width", 1.5);

  node.append("text")
    .text(d => d.label)
    .attr("fill", "#fff")
    .attr("font-size", "10px")
    .attr("text-anchor", "middle")
    .attr("dominant-baseline", "middle")
    .style("pointer-events", "none");



  // --- 5) Tooltip ---
  // Creates a tooltip element for displaying node information on hover.
  const tooltip = d3.select("body").append("div")
    .attr("class", "d3-tooltip")
    .style("position", "absolute")
    .style("z-index", "10")
    .style("visibility", "hidden")
    .style("background", "rgba(0,0,0,0.7)")
    .style("color", "#fff")
    .style("padding", "8px")
    .style("border-radius", "4px")
    .style("font-size", "12px");



  // --- 6) Interactivity (Hover & Tooltip) ---
  // Adds mouseover, mousemove, and mouseout event listeners for node interactivity and tooltip display.
  node.on("mouseover", (event, d) => {
      tooltip.html(`Label: ${d.label}<br>Group: ${d.group}<br>Value: ${d.value}`)
        .style("visibility", "visible")
        .style("top", (event.pageY - 10) + "px")
        .style("left", (event.pageX + 10) + "px");
      link.style('stroke', l => (l.source === d || l.target === d) ? '#fff' : '#999');
      link.style('stroke-opacity', l => (l.source === d || l.target === d) ? 1 : 0.6);
    })
    .on("mousemove", (event) => {
      tooltip.style("top", (event.pageY - 10) + "px").style("left", (event.pageX + 10) + "px");
    })
    .on("mouseout", () => {
      tooltip.style("visibility", "hidden");
      link.style('stroke', '#999').style('stroke-opacity', 0.6);
    });



  // --- 7) Tick ---
  // Updates the positions of nodes and links on each simulation tick.
  sim.on("tick", () => {
    link
      .attr("x1", d => d.source.x).attr("y1", d => d.source.y)
      .attr("x2", d => d.target.x).attr("y2", d => d.target.y);
    node.attr("transform", d => `translate(${d.x},${d.y})`);
  });



  // --- 8) Drag behaviour ---
  // Defines the drag behavior for nodes in the force-directed graph.
  function drag(sim) {
    return d3.drag()
      .on("start", (event, d) => {
        if (!event.active) sim.alphaTarget(0.3).restart();
        d.fx = d.x; d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x; d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) sim.alphaTarget(0);
        d.fx = null; d.fy = null;
      });
  }
}



// --- Chart.js Cognitive Load Graph ---











/**
 * Updates the fatigue bar's width based on the current video time.
 * It maps the video's currentTime to the corresponding cognitive load data point
 * and updates the HP bar fill accordingly.
 */
function updateFatigueBar() {
  const hpFill = document.getElementById('hpFill');
  const videoPlayer = document.querySelector('#videoPlayer .video-player-element');

  // Ensure elements and data exist before proceeding
  if (!hpFill || !videoPlayer || !AnalyzerShare.globalCognitiveLoadData.fatigueBarData || AnalyzerShare.globalCognitiveLoadData.fatigueBarData.length === 0) {
    hpFill.style.width = '100%'; // Default to full if no data or elements missing
    return;
  }

  // The window_size (5 seconds) is derived from the Python microservice's cognitive load calculation logic.
  const windowSize = 5; // seconds
  const currentTime = videoPlayer.currentTime;

  // Calculate the index in the fatigue data array corresponding to the current video time.
  const index = Math.floor(currentTime / windowSize);

  // Update the fatigue bar based on the calculated index.
  if (index >= 0 && index < AnalyzerShare.globalCognitiveLoadData.fatigueBarData.length) {
    const fatiguePercentage = AnalyzerShare.globalCognitiveLoadData.fatigueBarData[index];
    hpFill.style.width = `${Math.round(fatiguePercentage * 100)}%`;
  } else if (currentTime < 0) {
    // If current time is before the first data point, set to 100% (full fatigue bar).
    hpFill.style.width = '100%';
  } else {
    // If current time is beyond the last data point, set to the last calculated fatigue percentage.
    hpFill.style.width = `${Math.round(AnalyzerShare.globalCognitiveLoadData.fatigueBarData[AnalyzerShare.globalCognitiveLoadData.fatigueBarData.length - 1] * 100)}%`;
  }
}



// --- Loading State Management ---







// --- Job Status Polling ---

/**
 * Fetches the final graph and cognitive load data for a completed job from the backend.
 * Initializes the D3 graph and Chart.js cognitive load graph with the fetched data.
 *
 * @param {string} jobId - The ID of the completed video analysis job.
 */
async function fetchGraphAndCognitiveLoadData(jobId) {
  console.log(`Fetching final data for job ${jobId}`);
  const token = getToken();
  if (!token) {
    console.error("No token found for fetching analysis data.");
    return;
  }

  try {
    // Fetch graph data (nodes and links for the keyword network).
    const graphResponse = await fetch(`/api/jobs/${jobId}/graph`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!graphResponse.ok) throw new Error(`Graph data fetch failed: ${graphResponse.statusText}`);
    const graphData = await graphResponse.json();
    console.log("Received graph data:", graphData);
    initZettelGraphD3(graphData.nodes, graphData.links, 'zettelGraph');



    // Fetch cognitive load data (labels, instantaneous, and cumulative data).
    const cognitiveLoadResponse = await fetch(`/api/jobs/${jobId}/cognitive-load`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!cognitiveLoadResponse.ok) throw new Error(`Cognitive load data fetch failed: ${cognitiveLoadResponse.statusText}`);
    const cognitiveLoadData = await cognitiveLoadResponse.json();
    console.log("Received cognitive load data:", cognitiveLoadData);

    // Store fetched data globally for easy access by graph update functions.
    AnalyzerShare.globalCognitiveLoadData.labels = cognitiveLoadData.labels;
    AnalyzerShare.globalCognitiveLoadData.instantaneousLoadData = cognitiveLoadData.instantaneousLoadData;
    AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData = cognitiveLoadData.cumulativeLoadData;
    console.log("VidAnalyzer: Data assigned to AnalyzerShare.globalCognitiveLoadData:", AnalyzerShare.globalCognitiveLoadData);
    console.log("Updated AnalyzerShare.globalCognitiveLoadData:", AnalyzerShare.globalCognitiveLoadData);

    // Initialize the cognitive load graph with cumulative data by default.
    AnalyzerShare.updateCognitiveLoadGraph('cumulative', 'dualGraphCanvas', AnalyzerShare.globalCognitiveLoadData);

    // --- NEW: Calculate Fatigue Bar Data ---
    const totalCumulativeLoad = AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData.length > 0
      ? AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData[AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData.length - 1]
      : 0; // Max cumulative load

    AnalyzerShare.globalCognitiveLoadData.fatigueBarData = AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData.map(load => {
      if (totalCumulativeLoad === 0) return 1; // If no load, bar stays full
      return 1 - (load / totalCumulativeLoad); // 1 - normalized cumulative load
    });

    // Trigger Fatigue Bar update to reflect the initial state (video time 0)
    updateFatigueBar();

    AnalyzerShare.hideLoadingState('dualGraphCanvas'); // Hide loading overlay on success
  } catch (error) {
    console.error("Error fetching analysis results:", error);
    alert("Failed to fetch analysis results: " + error.message);
    AnalyzerShare.hideLoadingState('dualGraphCanvas'); // Hide loading overlay on failure
  }
}



// --- DOMContentLoaded: Entry Point ---

// This block executes once the DOM is fully loaded.
// It sets up event listeners for video drag-and-drop, file input, and cognitive load graph type selection.
document.addEventListener("DOMContentLoaded", function () {
  AnalyzerShare.initializeVideoPlayer('videoPlayer');

  const dropArea = document.getElementById("videoDrop");
  const videoInput = document.getElementById("videoInput");
  const videoPlayer = document.querySelector("#videoPlayer .video-player-element");
  const hpFill = document.getElementById('hpFill'); // Get reference to the HP fill element

  // Check for a job ID from session storage on page load
  const jobId = SessionManager.getJobId();
  if (jobId) {
    fetch(`/api/videos/info/${jobId}`)
      .then(response => {
        if (!response.ok) throw new Error('Video not found');
        return response.json();
      })
      .then(job => {
        const fileExtension = job.fileName.slice(job.fileName.lastIndexOf('.'));
        const videoUrl = `/uploads/${job.jobId}${fileExtension}`;
        console.log(`Loading video from URL: ${videoUrl}`);
        
        videoPlayer.src = videoUrl;
        videoPlayer.load();

        // Correctly show the player and hide the prompt
        const uploadHint = dropArea.querySelector('p');
        const playerWrapper = document.querySelector('#videoPlayer');
        if (uploadHint) uploadHint.style.display = 'none';
        if (playerWrapper) playerWrapper.style.display = 'block';

        fetchGraphAndCognitiveLoadData(jobId);
      })
      .catch(error => {
        console.error('Error loading video from Job ID:', error);
        SessionManager.clearJobId(); // Use the new session manager function
      });
  }

  // Set initial state of fatigue bar to 100% when the page loads
  if (hpFill) {
    hpFill.style.width = '100%';
  }

  if (dropArea && videoInput && videoPlayer) {
    const videoPlayerContainer = document.querySelector('#videoPlayer');

    // Stop propagation for clicks on the entire video player container
    if(videoPlayerContainer) {
      videoPlayerContainer.addEventListener('click', e => e.stopPropagation());
    }

    /**
     * Handles a selected video file, setting it as the video player source and initiating upload.
     * @param {File} file - The video file to handle.
     */
    const handleFile = (file) => {
      if (file && file.type.startsWith("video/")) {
        console.log("VidAnalyzer: Calling AnalyzerShare.showLoadingState for dualGraphCanvas and zettelGraph");
        AnalyzerShare.showLoadingState('dualGraphCanvas'); // Show loading overlay for cognitive load graph
        AnalyzerShare.showLoadingState('zettelGraph');    // Show loading overlay for keyword network graph
        videoPlayer.src = URL.createObjectURL(file);
        videoPlayer.load();
        AnalyzerShare.uploadVideos(file) // Use the shared upload function
          .then(data => {
            const jobId = Array.isArray(data) ? (data.length > 0 ? data[0].jobId : null) : data.jobId;
            if (jobId) {
              alert("업로드 완료! 분석을 시작합니다. Job ID: " + jobId);
              AnalyzerShare.pollJobStatus(
                jobId,
                (completedJobId) => { // onCompleted callback
                  alert(`Job ${completedJobId} finished successfully!`);
                  fetchGraphAndCognitiveLoadData(completedJobId); // Fetch and display results.
                  AnalyzerShare.hideLoadingState('dualGraphCanvas');
                  AnalyzerShare.hideLoadingState('zettelGraph');
                },
                (failedJobId, errorMessage) => { // onFailed callback
                  alert(`Job ${failedJobId} failed: ${errorMessage}`);
                  AnalyzerShare.hideLoadingState('dualGraphCanvas');
                  AnalyzerShare.hideLoadingState('zettelGraph');
                }
              );
            } else {
              alert("업로드에 성공했지만 Job ID를 받지 못했습니다.");
              AnalyzerShare.hideLoadingState('dualGraphCanvas');
              AnalyzerShare.hideLoadingState('zettelGraph');
            }
          })
          .catch(err => {
            AnalyzerShare.hideLoadingState('dualGraphCanvas');
            AnalyzerShare.hideLoadingState('zettelGraph');
          });
      } else {
        alert("Please upload a valid video file.");
      }
    };



    // Event listener for clicking the video drop area to open file input.
    dropArea.addEventListener("click", e => {
      // Prevent opening file input if clicking directly on the video player.
      if (e.target === videoPlayer || videoPlayer.contains(e.target)) return;
      videoInput.click();
    });
    // Stop propagation for video player clicks to avoid triggering dropArea click.
    videoPlayer.addEventListener("click", e => e.stopPropagation());



    // Event listeners for drag-and-drop visual feedback.
    ["dragover", "dragenter"].forEach((evt) =>
      dropArea.addEventListener(evt, (e) => {
        e.preventDefault();
        dropArea.classList.add("dragover"); // Add visual cue for drag-over.
      })
    );
    ["dragleave", "drop"].forEach((evt) =>
      dropArea.addEventListener(evt, () => dropArea.classList.remove("dragover")) // Remove visual cue.
    );



    // Event listener for dropping files onto the drop area.
    dropArea.addEventListener("drop", (e) => {
      e.preventDefault();
      handleFile(e.dataTransfer.files[0]); // Process the first dropped file.
    });



    // Event listener for selecting files via the file input.
    videoInput.addEventListener("change", (e) => {
      handleFile(e.target.files[0]); // Process the first selected file.
    });

    // Add event listener for video time updates to synchronize fatigue bar
    videoPlayer.addEventListener('timeupdate', updateFatigueBar);
  }



  // Event listeners for cognitive load graph type selection buttons.
  const showCumulativeBtn = document.getElementById('showCumulativeBtn');
  const showInstantaneousBtn = document.getElementById('showInstantaneousBtn');

  if (showCumulativeBtn && showInstantaneousBtn) {
    showCumulativeBtn.addEventListener('click', () => {
      AnalyzerShare.updateCognitiveLoadGraph('cumulative', 'dualGraphCanvas', AnalyzerShare.globalCognitiveLoadData);
      AnalyzerShare.setActiveButton(showCumulativeBtn, showInstantaneousBtn, 'cumulative');
    });

    showInstantaneousBtn.addEventListener('click', () => {
      AnalyzerShare.updateCognitiveLoadGraph('instantaneous', 'dualGraphCanvas', AnalyzerShare.globalCognitiveLoadData);
      AnalyzerShare.setActiveButton(showCumulativeBtn, showInstantaneousBtn, 'instantaneous'); // Corrected order of arguments
    });

    // Set initial active state on page load (cumulative is the default view)
    AnalyzerShare.setActiveButton(showCumulativeBtn, showInstantaneousBtn, 'cumulative');
  }

  // --- Modal Logic ---
  const zettelGraphModal = document.getElementById('zettelGraphModal');
  const cognitiveLoadModal = document.getElementById('cognitiveLoadModal');
  const expandZettelBtn = document.getElementById('expandZettelGraph');
  const expandCognitiveLoadBtn = document.getElementById('expandCognitiveLoadGraph');
  const closeZettelBtn = document.getElementById('closeZettelGraphModal');
  const closeCognitiveLoadBtn = document.getElementById('closeCognitiveLoadModal');

  expandZettelBtn.addEventListener('click', () => {
      zettelGraphModal.classList.add('visible');
      setTimeout(() => {
          initZettelGraphD3(globalGraphData.nodes, globalGraphData.links, 'zettelGraphModalContent');
      }, 100);
  });

  expandCognitiveLoadBtn.addEventListener('click', () => {
      cognitiveLoadModal.classList.add('visible');
      const currentType = document.getElementById('showInstantaneousBtn').classList.contains('active') ? 'instantaneous' : 'cumulative';
      const activeData = currentType === 'instantaneous' ? AnalyzerShare.globalCognitiveLoadData.instantaneousLoadData : AnalyzerShare.globalCognitiveLoadData.cumulativeLoadData;
      
      if (modalCognitiveLoadChartInstance) modalCognitiveLoadChartInstance.destroy();

      setTimeout(() => {
          modalCognitiveLoadChartInstance = AnalyzerShare.initCognitiveLoadGraph(AnalyzerShare.globalCognitiveLoadData.labels, activeData, currentType, 'cognitiveLoadModalCanvas');
      }, 100);
  });

  const closeModal = (modal, chartInstance, contentId) => {
    modal.classList.remove('visible');
    if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
    }
    if (contentId) {
        document.getElementById(contentId).innerHTML = '';
    }
  };

  closeZettelBtn.addEventListener('click', () => closeModal(zettelGraphModal, null, 'zettelGraphModalContent'));
  closeCognitiveLoadBtn.addEventListener('click', () => closeModal(cognitiveLoadModal, modalCognitiveLoadChartInstance));

  zettelGraphModal.addEventListener('click', (e) => {
      if (e.target === zettelGraphModal) closeModal(zettelGraphModal, null, 'zettelGraphModalContent');
  });

  cognitiveLoadModal.addEventListener('click', (e) => {
      if (e.target === cognitiveLoadModal) closeModal(cognitiveLoadModal, modalCognitiveLoadChartInstance);
  });
});