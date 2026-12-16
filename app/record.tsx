
import { useEffect, useState } from 'react';
import { View, Text, Alert, ActivityIndicator, ScrollView, Switch, BackHandler } from 'react-native';
import { useLocalSearchParams, useNavigation, router } from 'expo-router';
import Button from '../components/Button';
import SwipeToConfirm from '../components/SwipeToConfirm';
import { colors, commonStyles, buttonStyles } from '../styles/commonStyles';
import { useSensorRecorder } from '../hooks/useSensorRecorder';
import { usePersistentNotification } from '../hooks/usePersistentNotification';
import { useInactivityDetector } from '../hooks/useInactivityDetector';
import { CRIASLogo } from './_layout';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import i18n from '../utils/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKGROUND_GPS_KEY = 'background_gps_enabled';

export default function RecordScreen() {
  const { vehicle } = useLocalSearchParams<{ vehicle?: string }>();
  const navigation = useNavigation();
  const [started, setStarted] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showFeedbackOptions, setShowFeedbackOptions] = useState(false);
  const [completedRideId, setCompletedRideId] = useState<string | null>(null);
  const [backgroundGpsEnabled, setBackgroundGpsEnabled] = useState(false);
  const [loadingBackgroundGps, setLoadingBackgroundGps] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(BACKGROUND_GPS_KEY);
        if (saved !== null) {
          setBackgroundGpsEnabled(saved === 'true');
        }
      } catch (e) {
        console.log('Error loading background GPS setting:', e);
      } finally {
        setLoadingBackgroundGps(false);
      }
    })();
  }, []);

  const handleBackgroundGpsChange = async (value: boolean) => {
    setBackgroundGpsEnabled(value);
    try {
      await AsyncStorage.setItem(BACKGROUND_GPS_KEY, value ? 'true' : 'false');
    } catch (e) {
      console.log('Error saving background GPS setting:', e);
    }
  };

  const {
    isRecording,
    canRecord,
    error,
    startRecording,
    stopRecording,
    latestPositionRef,
    gpsActiveRef,
  } = useSensorRecorder(vehicle || 'unknown', backgroundGpsEnabled);

  usePersistentNotification(isRecording);
  useInactivityDetector(isRecording, latestPositionRef, gpsActiveRef);

  useEffect(() => {
    if (!vehicle) {
      Alert.alert(
        i18n.t('record.vehicleMissing'), 
        i18n.t('record.vehicleMissingMessage'), 
        [{ text: i18n.t('common.ok'), onPress: () => router.replace('/vehicle') }]
      );
    }
  }, [vehicle]);

  useEffect(() => {
    if (error) {
      Alert.alert(i18n.t('record.cannotStart'), error, [{ text: i18n.t('common.ok') }]);
    }
  }, [error]);

  const getVehicleLabel = (vehicleId: string) => {
    return i18n.t(`vehicle.vehicles.${vehicleId}`);
  };

  const confirmLeave = () => {
    Alert.alert(
      i18n.t('record.leaveConfirmTitle'),
      i18n.t('record.leaveConfirmMessage'),
      [
        { text: i18n.t('common.cancel'), style: 'cancel' },
        {
          text: i18n.t('record.uploadAndLeave'),
          style: 'destructive',
          onPress: async () => {
            setFinishing(true);
            const result = await stopRecording();
            if (result) {
              const { uploadRide } = await import('../services/uploader');
              const dir = FileSystem.documentDirectory + 'rides/' + result.rideId;
              let status = 'failed';
              try {
                status = await uploadRide({ sensorCsvPath: result.sensorCsvPath, gpsCsvPath: result.gpsCsvPath, metadata: result.metadata });
              } catch (e: any) {
                Alert.alert(i18n.t('record.uploadFailed'), i18n.t('record.uploadFailedMessage'));
              }
              // Only delete local files once the ride is safely in Supabase;
              // otherwise keep them on the device so the data is not lost.
              if (status === 'uploaded') {
                try {
                  await FileSystem.deleteAsync(dir, { idempotent: true });
                } catch (e) {
                  console.log('Error deleting ride directory:', e);
                }
              } else {
                console.log('Upload did not complete (' + status + '), keeping ride files at', dir);
              }
            }
            setFinishing(false);
            router.back();
          },
        },
      ]
    );
  };

  // iOS: the swipe-back gesture would leave the screen without asking,
  // so disable it while a recording is running.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isRecording });
  }, [navigation, isRecording]);

  // Android: ask before the hardware back button leaves a running recording.
  useEffect(() => {
    if (isRecording) {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        confirmLeave();
        return true;
      });
      return () => backHandler.remove();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  const handleStart = async () => {
    if (!canRecord) {
      Alert.alert(
        i18n.t('record.notReady'), 
        i18n.t('record.notReady'), 
        [{ text: i18n.t('common.ok') }]
      );
      return;
    }
    console.log('Starting recording…');
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const ok = await startRecording();
    if (ok) {
      setStarted(true);
    } else {
      Alert.alert(
        i18n.t('record.failedToStart'), 
        i18n.t('record.failedToStartMessage')
      );
    }
  };

  const confirmStop = () => {
    Alert.alert(
      i18n.t('record.stopConfirmTitle'),
      i18n.t('record.stopConfirmMessage'),
      [
        { text: i18n.t('common.cancel'), style: 'cancel' },
        {
          text: i18n.t('common.stop'),
          style: 'destructive',
          onPress: async () => {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setFinishing(true);
            const result = await stopRecording();
            setFinishing(false);

            if (result) {
              const { sensorCsvPath, gpsCsvPath } = result;
              setCompletedRideId(result.rideId);
              setShowFeedbackOptions(true);
              Alert.alert(
                i18n.t('record.uploadTitle'),
                i18n.t('record.uploadMessage'),
                [
                  {
                    text: i18n.t('record.later'),
                    onPress: () => {
                      // Don't ask feedback here, let user choose with buttons
                    },
                  },
                  {
                    text: i18n.t('record.upload'),
                    onPress: async () => {
                      try {
                        const { uploadRide } = await import('../services/uploader');
                        await uploadRide({ sensorCsvPath, gpsCsvPath, metadata: result.metadata });
                        // Don't ask feedback here, let user choose with buttons
                      } catch (e: any) {
                        Alert.alert(i18n.t('record.uploadFailed'), e?.message || 'Unknown error');
                      }
                    },
                  },
                ]
              );
            } else {
              Alert.alert(
                i18n.t('record.stopFailed'), 
                i18n.t('record.stopFailedMessage')
              );
            }
          },
        },
      ]
    );
  };

  if (!started) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[commonStyles.content, { padding: 20 }]}>
          <Text style={commonStyles.title}>{i18n.t('record.readyTitle')}</Text>
          <Text style={commonStyles.text}>
            {i18n.t('record.vehicle', { vehicle: vehicle ? getVehicleLabel(vehicle) : 'unknown' })}
          </Text>
          <Text style={[commonStyles.text, { marginTop: 10 }]}>
            {i18n.t('record.description')}
          </Text>

          {!loadingBackgroundGps && (
            <View style={[commonStyles.card, { marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={commonStyles.subtitle}>{i18n.t('record.backgroundGps')}</Text>
                <Text style={[commonStyles.text, { fontSize: 13 }]}>{i18n.t('record.backgroundGpsDescription')}</Text>
              </View>
              <Switch
                value={backgroundGpsEnabled}
                onValueChange={handleBackgroundGpsChange}
                trackColor={{ false: '#3A3A5A', true: '#64B5F6' }}
                thumbColor={backgroundGpsEnabled ? '#FFFFFF' : '#B0B0B0'}
              />
            </View>
          )}

          <Button 
            text={i18n.t('common.start')} 
            onPress={handleStart} 
            style={[buttonStyles.instructionsButton, { marginTop: 20 }]} 
          />
          <Button 
            text={i18n.t('common.back')} 
            onPress={() => router.back()} 
            style={[buttonStyles.backButton, { marginTop: 10 }]} 
          />
          
          {/* CRIAS Solutions Logo at bottom of page content */}
          <CRIASLogo />
        </View>
      </ScrollView>
    );
  }

  if (showFeedbackOptions && completedRideId) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[commonStyles.content, { padding: 20 }]}>
          <Text style={commonStyles.title}>{i18n.t('record.rideCompleteTitle')}</Text>
          <Text style={[commonStyles.text, { marginBottom: 20 }]}>
            {i18n.t('record.rideCompleteMessage')}
          </Text>
          
          <Button
            text={i18n.t('record.viewStatistics')}
            onPress={() => {
              console.log('Navigating to feedback with rideId:', completedRideId);
              router.replace({ pathname: '/feedback', params: { rideId: completedRideId } });
            }}
            style={[buttonStyles.instructionsButton, { marginBottom: 10 }]}
          />
          
          <Button
            text={i18n.t('record.startNewRide')}
            onPress={() => router.replace('/vehicle')}
            style={[buttonStyles.backButton]}
          />
          
          {/* CRIAS Solutions Logo at bottom of page content */}
          <CRIASLogo />
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={[commonStyles.container, { padding: 20 }]}>
      <View style={{ width: '100%', maxWidth: 800, alignItems: 'center', justifyContent: 'center', flex: 1 }}>
        <Text style={commonStyles.title}>{i18n.t('record.recordingTitle')}</Text>
        <Text style={commonStyles.text}>{i18n.t('record.recordingDescription')}</Text>
        <ActivityIndicator style={{ marginVertical: 20 }} color={colors.accent} />
        <SwipeToConfirm
          text={i18n.t('record.swipeToStop')}
          trackColor="#1e2a44"
          thumbColor="#64B5F6"
          onConfirmed={confirmStop}
        />
        <Button
          text={i18n.t('common.back')}
          onPress={confirmLeave}
          disabled={finishing}
          style={[buttonStyles.backButton, { marginTop: 20 }]}
        />
        {finishing && (
          <Text style={[commonStyles.text, { marginTop: 10 }]}>
            {i18n.t('record.finalizingFiles')}
          </Text>
        )}
      </View>
    </View>
  );
}
