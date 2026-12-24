import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  Image,
  ActivityIndicator,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from './ui';
import { useTheme } from '../context/ThemeContext';
import type { AppColors } from '../theme';
import { spacing, typography } from '../theme';

type Props = {
  visible: boolean
  busy?: boolean
  uploadError?: string
  onCancel: () => void
  onConfirm: (payload: { uri: string; type: string; fileName: string }) => void | Promise<void>
}

const PAD_HTML = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<style>
  html,body{margin:0;height:100%;background:#f7faf9;overflow:hidden;font-family:sans-serif}
  #wrap{display:flex;flex-direction:column;height:100%}
  #hint{padding:10px 12px;font:600 13px/1.3 sans-serif;color:#355}
  #canvas{flex:1;width:100%;touch-action:none;background:#fff;border-top:1px solid #d7e3df;border-bottom:1px solid #d7e3df}
</style>
</head>
<body>
<div id="wrap">
  <div id="hint">Customer: sign inside the box with finger or stylus</div>
  <canvas id="canvas"></canvas>
</div>
<script>
(function(){
  const canvas=document.getElementById('canvas');
  const ctx=canvas.getContext('2d');
  let drawing=false, strokes=0, last=null;

  function size(){
    const ratio=Math.max(window.devicePixelRatio||1,1);
    const w=canvas.clientWidth, h=canvas.clientHeight;
    canvas.width=Math.floor(w*ratio);
    canvas.height=Math.floor(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.strokeStyle='#10231f';
    ctx.lineWidth=2.6;
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,0,w,h);
    strokes=0;
  }
  size();
  window.addEventListener('resize', size);

  function pos(e){
    const t=e.touches&&e.touches[0] ? e.touches[0] : e;
    const r=canvas.getBoundingClientRect();
    return {x:t.clientX-r.left,y:t.clientY-r.top};
  }
  function start(e){
    e.preventDefault();
    drawing=true;
    last=pos(e);
    strokes+=1;
  }
  function move(e){
    if(!drawing) return;
    e.preventDefault();
    const p=pos(e);
    ctx.beginPath();
    ctx.moveTo(last.x,last.y);
    ctx.lineTo(p.x,p.y);
    ctx.stroke();
    last=p;
    strokes+=1;
  }
  function end(e){
    if(!drawing) return;
    e.preventDefault();
    drawing=false;
    last=null;
  }
  canvas.addEventListener('touchstart',start,{passive:false});
  canvas.addEventListener('touchmove',move,{passive:false});
  canvas.addEventListener('touchend',end,{passive:false});
  canvas.addEventListener('mousedown',start);
  canvas.addEventListener('mousemove',move);
  canvas.addEventListener('mouseup',end);
  canvas.addEventListener('mouseleave',end);

  function post(type, payload){
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:type}, payload||{})));
  }

  window.__sigClear=function(){ size(); post('cleared'); };
  window.__sigExport=function(){
    if(strokes < 8){
      post('empty');
      return;
    }
    const dataUrl=canvas.toDataURL('image/png');
    // strip header for size check
    const b64=dataUrl.split(',')[1]||'';
    if(b64.length < 800){
      post('empty');
      return;
    }
    post('signature',{ dataUrl:dataUrl });
  };
  post('ready');
})();
</script>
</body>
</html>`;

export function SignaturePad({ visible, busy, uploadError, onCancel, onConfirm }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const webRef = useRef<{ injectJavaScript?: (script: string) => void } | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [padError, setPadError] = useState('');
  const submitRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setPreviewUri(null);
      setPadError('');
    }
  }, [visible]);

  const resetLocal = () => {
    setPreviewUri(null);
    setPadError('');
  };

  const onMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string
        dataUrl?: string
      };
      if (msg.type === 'empty') {
        setPadError('Signature is empty — ask the customer to sign on screen');
        setPreviewUri(null);
        return;
      }
      if (msg.type === 'cleared') {
        resetLocal();
        return;
      }
      if (msg.type === 'signature' && msg.dataUrl) {
        setPadError('');
        setPreviewUri(msg.dataUrl);
      }
    } catch {
      setPadError('Could not read signature');
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Customer signature</Text>
            <Text style={styles.hint}>Proof of delivery</Text>
          </View>
          <Pressable onPress={onCancel} disabled={busy}>
            <Text style={styles.close}>Close</Text>
          </Pressable>
        </View>

        {previewUri ? (
          <View style={styles.previewWrap}>
            <Text style={styles.hint}>Preview — confirm before upload</Text>
            <Image source={{ uri: previewUri }} style={styles.preview} resizeMode="contain" />
            {uploadError ? (
              <Text style={styles.error}>
                {uploadError}
                {'\n'}
                Tap “Use this signature” to try again, or Redraw to capture a new one.
              </Text>
            ) : null}
            {padError ? <Text style={styles.error}>{padError}</Text> : null}
            <PrimaryButton
              label={busy ? 'Uploading…' : 'Use this signature'}
              disabled={busy}
              onPress={() => {
                if (submitRef.current) return;
                submitRef.current = true;
                void Promise.resolve().then(() => onConfirm({
                  uri: previewUri,
                  type: 'image/png',
                  fileName: 'customer-signature.png',
                })).catch(err => setPadError(err instanceof Error ? err.message : 'Could not save signature'))
                  .finally(() => { submitRef.current = false; });
              }}
            />
            <PrimaryButton
              label="Redraw"
              disabled={busy}
              onPress={() => {
                resetLocal();
                webRef.current?.injectJavaScript?.('window.__sigClear && window.__sigClear(); true;');
              }}
            />
          </View>
        ) : (
          <>
            <Text style={[styles.hint, { marginHorizontal: spacing.lg, marginBottom: 10 }]}>Sign within the white area using a finger or stylus.</Text>
            <View style={styles.padWrap}>
              {/* WebView prop typings are incomplete under RN 0.88 + TS — runtime API is fine. */}
              <WebView
                // @ts-expect-error react-native-webview ref typings collapse to never
                ref={webRef}
                originWhitelist={['*']}
                source={{ html: PAD_HTML }}
                onMessage={onMessage}
                javaScriptEnabled
                domStorageEnabled
                scrollEnabled={false}
                style={styles.webview}
              />
            </View>
            {padError ? <Text style={styles.error}>{padError}</Text> : null}
            <View style={styles.actions}>
              <PrimaryButton
                label="Clear"
                disabled={busy}
                onPress={() => {
                  setPadError('');
                  webRef.current?.injectJavaScript?.('window.__sigClear && window.__sigClear(); true;');
                }}
              />
              <PrimaryButton
                label="Preview signature"
                disabled={busy}
                onPress={() => {
                  setPadError('');
                  webRef.current?.injectJavaScript?.('window.__sigExport && window.__sigExport(); true;');
                }}
              />
              {busy ? <ActivityIndicator color={colors.primary} /> : null}
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

function createStyles(colors: AppColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    title: { ...typography.title, fontSize: 18, color: colors.text },
    close: { color: colors.primary, fontWeight: '700' },
    padWrap: {
      flex: 1,
      marginHorizontal: spacing.lg,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    webview: { flex: 1, backgroundColor: '#fff' },
    actions: {
      padding: spacing.lg,
      gap: 10,
    },
    previewWrap: {
      flex: 1,
      padding: spacing.lg,
      gap: 12,
    },
    preview: {
      flex: 1,
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    hint: { color: colors.textSecondary, fontWeight: '600' },
    error: { color: colors.danger, paddingHorizontal: spacing.lg, marginTop: 8 },
  });
}
