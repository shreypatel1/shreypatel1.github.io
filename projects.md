---
layout: default
title: Projects
---

{% include nav.html %}

<main id="content">
  <h1>Projects</h1>
  <p>Below are selected, featured projects with brief descriptions, technologies used, and key outcomes. Click a project to see more details (or get in touch for a demo).</p>

  <section id="autonomy">
    <h2>Autonomous Navigation Stack</h2>
    <div class="project-card">
      <img class="thumb" src="/assets/img/autonomy.png" alt="Autonomous Navigation thumbnail"/>
      <div class="project-body">
        <p>End-to-end navigation pipeline for indoor mobile robots combining mapping, localization, and motion planning. The system fuses LiDAR and visual odometry, runs real-time state estimation, and includes dynamic obstacle handling.</p>
        <p><strong>Tech:</strong> ROS, C++, Python, LiDAR, SLAM, EKF/UKF</p>
      </div>
    </div>
  </section>

  <section id="vision">
    <h2>Vision-Based Manipulation</h2>
    <div class="project-card">
      <img class="thumb" src="/assets/img/vision.png" alt="Vision-Based Manipulation thumbnail"/>
      <div class="project-body">
        <p>Perception stack for grasp detection and 6-DoF pose estimation using depth sensors and deep learning models. Integrated perception output with motion planning to enable closed-loop grasping.</p>
        <p><strong>Tech:</strong> PyTorch, OpenCV, ROS, MoveIt, depth cameras</p>
      </div>
    </div>
  </section>

  <section id="control">
    <h2>Realtime Control Systems</h2>
    <div class="project-card">
      <img class="thumb" src="/assets/img/control.png" alt="Realtime Control Systems thumbnail"/>
      <div class="project-body">
        <p>Low-latency controllers and safety monitors for actuator-level control. Implemented firmware and control algorithms for microcontroller-based systems and integrated telemetry for tuning.</p>
        <p><strong>Tech:</strong> Embedded C/C++, RTOS primitives, control theory</p>
      </div>
    </div>
  </section>

  <section id="crack-detection">
    <h2>Data collection & Heat Map Generation (Crack Detection)</h2>
    <div class="project-card">
      <img class="thumb" src="/assets/img/crack_detection.png" alt="Crack detection thumbnail"/>
      <div class="project-body">
        <p>Dataset collection and heat map generation using a robotic dog fused with a FLIR thermal sensor. Work published at IEEE SoutheastCon 2024.</p>
        <p><strong>Publication:</strong> Chagoya, J., Patel, S., Koduru, C., Kovarovics, A., Tanveer, M. H., & Voicu, R. C. (2024). Data collection, heat map generation for crack detection using robotic dog fused with FLIR sensor. IEEE SoutheastCon 2024, Atlanta, GA, USA, 824-829.</p>
      </div>
    </div>
  </section>

  <section id="grasping-pub">
    <h2>Autonomous Robotic Grasping (Publication)</h2>
    <div class="project-card">
      <img class="thumb" src="/assets/img/grasping.png" alt="Autonomous grasping thumbnail"/>
      <div class="project-body">
        <p>3D point cloud analysis with stereo cameras to enable autonomous grasping in unpredictable environments. Published at IEEE SoutheastCon 2025.</p>
        <p><strong>Publication:</strong> Patel, S., Kovarovics, A., More, A. M., Fletcher, M., Chun, C., Tanveer, M. H., Chakravarty, S., & Voicu, R. C. (2025). Towards autonomous robotic grasping: 3D point cloud analysis with stereo cameras in unpredictable environments. IEEE SoutheastCon 2025, Concord, NC, USA, pp. 520-525.</p>
      </div>
    </div>
  </section>

</main>

{% include footer.html %}
</main>
