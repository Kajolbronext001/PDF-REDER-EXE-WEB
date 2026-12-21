using System.ComponentModel;
using System.Diagnostics;
using System.Windows;
using System.Windows.Input;
using System.Windows.Threading;
using FolioReader.Models;
using FolioReader.Services;
using FolioReader.ViewModels;

namespace FolioReader;

public partial class MainWindow : Window
{
    private const string DevName = "Kajol Sardar + Ai";
    private const string WhatsappNumber = "+8801787850840";
    private const string WhatsappUrl = "https://wa.me/8801787850840";
    private const string FacebookUrl = "https://www.facebook.com/share/1MTYo87sVg/";
    private const string TiktokId = "kajol_sardar";
    private const string TiktokUrl = "https://www.tiktok.com/@kajol_sardar";

    private readonly MainViewModel _viewModel;
    private readonly DispatcherTimer _autoScrollTimer;
    private readonly DispatcherTimer _startupPopupTimer;
    private int _scrollDirection; // 0 = stopped, 1 = forward, -1 = reverse

    public MainWindow()
    {
        InitializeComponent();
        _viewModel = new MainViewModel();
        DataContext = _viewModel;

        _autoScrollTimer = new DispatcherTimer
        {
            Interval = TimeSpan.FromMilliseconds(16)
        };
        _autoScrollTimer.Tick += AutoScrollTimer_Tick;

        _startupPopupTimer = new DispatcherTimer
        {
            Interval = TimeSpan.FromSeconds(2)
        };
        _startupPopupTimer.Tick += (_, _) =>
        {
            _startupPopupTimer.Stop();
            StartupAboutPopup.Visibility = Visibility.Collapsed;
        };

        _viewModel.PropertyChanged += ViewModel_PropertyChanged;
    }

    private void MainWindow_Loaded(object sender, RoutedEventArgs e)
    {
        StartupSoundService.PlayStartupChime();
        StartupAboutPopup.Visibility = Visibility.Visible;
        _startupPopupTimer.Start();
    }

    private void ViewModel_PropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(MainViewModel.IsFullscreen))
        {
            if (_viewModel.IsFullscreen)
            {
                TopBar.Visibility = Visibility.Collapsed;
                WindowStyle = WindowStyle.None;
                WindowState = WindowState.Maximized;
            }
            else
            {
                TopBar.Visibility = Visibility.Visible;
                WindowStyle = WindowStyle.SingleBorderWindow;
                WindowState = WindowState.Normal;
            }
        }
    }

    private void AutoScrollTimer_Tick(object? sender, EventArgs e)
    {
        if (_scrollDirection == 0 || !_viewModel.IsReadingView)
        {
            _autoScrollTimer.Stop();
            return;
        }

        double delta = _viewModel.AutoScrollSpeed * 0.016 * _scrollDirection;
        double nextOffset = ReaderScrollViewer.VerticalOffset + delta;

        if (_scrollDirection > 0 && nextOffset >= ReaderScrollViewer.ScrollableHeight)
        {
            if (_viewModel.CurrentPage < _viewModel.TotalPages)
            {
                _viewModel.NavigateToPage(_viewModel.CurrentPage + 1);
                ReaderScrollViewer.ScrollToVerticalOffset(0);
            }
            else
            {
                StopAutoScroll();
            }
            return;
        }

        if (_scrollDirection < 0 && nextOffset <= 0)
        {
            if (_viewModel.CurrentPage > 1)
            {
                _viewModel.NavigateToPage(_viewModel.CurrentPage - 1);
                ReaderScrollViewer.ScrollToBottom();
            }
            else
            {
                StopAutoScroll();
            }
            return;
        }

        ReaderScrollViewer.ScrollToVerticalOffset(nextOffset);
    }

    private void StartScrollForward_Click(object sender, RoutedEventArgs e)
    {
        _scrollDirection = 1;
        _autoScrollTimer.Start();
    }

    private void StartScrollReverse_Click(object sender, RoutedEventArgs e)
    {
        _scrollDirection = -1;
        _autoScrollTimer.Start();
    }

    private void StopAutoScroll_Click(object sender, RoutedEventArgs e) => StopAutoScroll();

    private void StopAutoScroll()
    {
        _scrollDirection = 0;
        _autoScrollTimer.Stop();
    }

    private void OpenAbout_Click(object sender, RoutedEventArgs e)
    {
        StartupAboutPopup.Visibility = Visibility.Collapsed;
        AboutOverlay.Visibility = Visibility.Visible;
    }

    private void OpenAbout_Click(object sender, MouseButtonEventArgs e)
    {
        StartupAboutPopup.Visibility = Visibility.Collapsed;
        AboutOverlay.Visibility = Visibility.Visible;
    }

    private void CloseAbout_Click(object sender, RoutedEventArgs e) => AboutOverlay.Visibility = Visibility.Collapsed;
    private void PlayChime_Click(object sender, RoutedEventArgs e) => StartupSoundService.PlayStartupChime();

    private void CopyDev_Click(object sender, RoutedEventArgs e) => Clipboard.SetText(DevName);
    private void CopyWhatsapp_Click(object sender, RoutedEventArgs e) => Clipboard.SetText(WhatsappNumber);
    private void CopyFacebook_Click(object sender, RoutedEventArgs e) => Clipboard.SetText(FacebookUrl);
    private void CopyTiktok_Click(object sender, RoutedEventArgs e) => Clipboard.SetText(TiktokId);

    private void OpenWhatsapp_Click(object sender, RoutedEventArgs e) => OpenUrl(WhatsappUrl);
    private void OpenFacebook_Click(object sender, RoutedEventArgs e) => OpenUrl(FacebookUrl);
    private void OpenTiktok_Click(object sender, RoutedEventArgs e) => OpenUrl(TiktokUrl);

    private static void OpenUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch
        {
            // Ignore if default browser cannot launch
        }
    }

    private void MainWindow_KeyDown(object sender, KeyEventArgs e)
    {
        if (Keyboard.FocusedElement is System.Windows.Controls.TextBox)
            return;

        bool ctrl = (Keyboard.Modifiers & ModifierKeys.Control) == ModifierKeys.Control;

        if (ctrl && e.Key == Key.O) { _viewModel.OpenPdfDialog(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.D) { _viewModel.ToggleOriginalDark(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.B) { _viewModel.ToggleCurrentPageBookmark(); e.Handled = true; return; }
        if (ctrl && e.Key == Key.F) { _viewModel.IsAppearanceOpen = true; e.Handled = true; return; }
        if (e.Key == Key.F11) { _viewModel.IsFullscreen = !_viewModel.IsFullscreen; e.Handled = true; return; }
        if (e.Key == Key.Escape)
        {
            if (AboutOverlay.Visibility == Visibility.Visible) AboutOverlay.Visibility = Visibility.Collapsed;
            else if (_viewModel.IsFullscreen) _viewModel.IsFullscreen = false;
            e.Handled = true;
            return;
        }

        if (e.Key == Key.A)
        {
            AboutOverlay.Visibility = AboutOverlay.Visibility == Visibility.Visible ? Visibility.Collapsed : Visibility.Visible;
            e.Handled = true;
            return;
        }

        if (!_viewModel.IsReadingView) return;

        switch (e.Key)
        {
            case Key.Right:
            case Key.PageDown:
                _viewModel.NavigateToPage(_viewModel.CurrentPage + 1);
                e.Handled = true;
                break;
            case Key.Left:
            case Key.PageUp:
                _viewModel.NavigateToPage(_viewModel.CurrentPage - 1);
                e.Handled = true;
                break;
            case Key.OemPlus:
            case Key.Add:
                _viewModel.SetZoom(_viewModel.ZoomFactor + 0.15);
                e.Handled = true;
                break;
            case Key.OemMinus:
            case Key.Subtract:
                _viewModel.SetZoom(_viewModel.ZoomFactor - 0.15);
                e.Handled = true;
                break;
            case Key.D:
                _viewModel.ToggleOriginalDark();
                e.Handled = true;
                break;
            case Key.I:
                _viewModel.SetColorMode(_viewModel.SelectedColorMode == PdfColorMode.FullInversion ? PdfColorMode.Original : PdfColorMode.FullInversion);
                e.Handled = true;
                break;
            case Key.E:
                _viewModel.SetColorMode(_viewModel.SelectedColorMode == PdfColorMode.EyeComfort ? PdfColorMode.Original : PdfColorMode.EyeComfort);
                e.Handled = true;
                break;
            case Key.D1:
                _viewModel.SetColorMode(PdfColorMode.Original);
                e.Handled = true;
                break;
            case Key.D4:
                _viewModel.SetColorMode(PdfColorMode.Sepia);
                e.Handled = true;
                break;
            case Key.D5:
                _viewModel.SetColorMode(PdfColorMode.Grayscale);
                e.Handled = true;
                break;
            case Key.D7:
                _viewModel.SetColorMode(PdfColorMode.Custom);
                e.Handled = true;
                break;
            case Key.D2:
                _viewModel.ToggleLayout();
                e.Handled = true;
                break;
            case Key.B:
                _viewModel.ToggleCurrentPageBookmark();
                e.Handled = true;
                break;
            case Key.C:
                _viewModel.IsAppearanceOpen = !_viewModel.IsAppearanceOpen;
                e.Handled = true;
                break;
            case Key.S:
                if (_scrollDirection == 0) { _scrollDirection = 1; _autoScrollTimer.Start(); }
                else StopAutoScroll();
                e.Handled = true;
                break;
        }
    }

    private void MainWindow_Closed(object? sender, EventArgs e)
    {
        StopAutoScroll();
        _startupPopupTimer.Stop();
        _viewModel.Dispose();
    }
}
