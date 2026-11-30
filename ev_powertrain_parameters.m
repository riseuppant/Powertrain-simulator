% EV schema-v2 parameter template for ev_powertrain_simulation.m
% Replace every ASSUMPTION placeholder before running. No new values are guessed.
P.mass_kg = 1320;                 % paper-derived, Kiyakli & Solmaz Table 7/8
P.Cd = 0.29;                      % paper-derived, Table 8
P.Crr = 0.013;                    % paper-derived asphalt value, Table 3
P.rho_air = 1.225;                % ASSUMPTION: replace/confirm
P.frontalArea_m2 = NaN;           % ASSUMPTION: replace
P.wheelRadius_m = NaN;            % ASSUMPTION: replace
P.finalDriveRatio = NaN;          % ASSUMPTION: replace
P.eta_finalDrive = NaN;           % ASSUMPTION: replace
P.eta_motor = NaN;                % ASSUMPTION: replace or provide map
P.useMotorEfficiencyMap = false;
P.motorEfficiencyMapFile = 'motor_efficiency_map.csv';
P.eta_inverter = NaN;             % ASSUMPTION: replace
P.maxMotorTorque_Nm = NaN;        % ASSUMPTION: replace from motor data
P.maxMotorPower_W = NaN;          % ASSUMPTION: replace from motor data
P.maxMotorSpeed_rpm = NaN;        % ASSUMPTION: replace from motor data
P.maxBrakeForce_N = NaN;          % ASSUMPTION: replace
P.regenRecoveryFactor = NaN;      % ASSUMPTION: interpreted as brake-force share, verify
P.regenMaxPower_W = NaN;          % ASSUMPTION: replace, motor shaft power cap
P.regenMinSpeed_mps = NaN;        % ASSUMPTION: replace
P.rotationalInertiaFactor = NaN;  % ASSUMPTION: k_rot >= 1, replace
P.batteryCapacity_kWh = NaN;      % ASSUMPTION: replace
P.initialSOC = 0.90;              % ASSUMPTION/demo setting; fraction
P.auxPower_W = NaN;               % ASSUMPTION: replace with positive baseline
P.g = 9.81;                       % standard gravity
% Required only when drive_cycle.csv supplies curvature_1pm in column 6.
P.cgToFrontAxle_m = NaN;          % ASSUMPTION: use vehicle geometry data
P.cgToRearAxle_m = NaN;           % ASSUMPTION: use vehicle geometry data
P.corneringStiffnessFront_Nprad = NaN; % ASSUMPTION: tire data or identified value
P.corneringStiffnessRear_Nprad = NaN;  % ASSUMPTION: tire data or identified value
P.parameterSources = struct( ...
 'mass_kg','paper-derived','Cd','paper-derived','Crr','paper-derived', ...
 'rho_air','assumed','frontalArea_m2','assumed','wheelRadius_m','assumed', ...
 'finalDriveRatio','assumed','eta_finalDrive','assumed','eta_motor','assumed', ...
 'eta_inverter','assumed','maxMotorTorque_Nm','assumed','maxMotorPower_W','assumed', ...
 'maxMotorSpeed_rpm','assumed','maxBrakeForce_N','assumed','regenRecoveryFactor','assumed', ...
 'regenMaxPower_W','assumed','regenMinSpeed_mps','assumed', ...
 'rotationalInertiaFactor','assumed','batteryCapacity_kWh','assumed', ...
 'initialSOC','assumed','auxPower_W','assumed','g','standard', ...
 'cgToFrontAxle_m','assumed','cgToRearAxle_m','assumed', ...
 'corneringStiffnessFront_Nprad','assumed','corneringStiffnessRear_Nprad','assumed');
% Example call after replacing placeholders:
% R = ev_powertrain_simulation(P,'drive_cycle.csv','runs/baseline');
