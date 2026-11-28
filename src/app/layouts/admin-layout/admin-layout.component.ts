import { Component, ElementRef, ViewChild, HostListener, OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { LoginService } from '../../services/login.service';
import { administrationLink, localLabPanel } from '../../operations/administration-link';
import { environment } from '../../../environments/environment';
@Component({ selector: 'app-admin-layout', templateUrl: './admin-layout.component.html', styleUrls: ['./admin-layout.component.scss'] })
export class AdminLayoutComponent implements OnDestroy {
    readonly lab = localLabPanel;
    @ViewChild('navToggle') navToggle: ElementRef<HTMLButtonElement>;
    @ViewChild('navClose') navClose: ElementRef<HTMLButtonElement>;
    open = false;
    openDrawer() { this.open = true; setTimeout(() => this.navClose?.nativeElement.focus()); }
    @HostListener('window:resize')
    responsive() { if (this.open && window.innerWidth > 910) this.close(); }
    catalogOpen = sessionStorage.getItem('pilo-catalog-open') === 'true';
    toggleCatalog() {
        this.catalogOpen = !this.catalogOpen;
        sessionStorage.setItem('pilo-catalog-open', String(this.catalogOpen));
    }
    private revealCurrentGroup() {
        if (this.groups[2].items.some(item => '/' + item[0] === this.router.url.split('?')[0])) this.catalogOpen = true;
    }
    preview = environment.preview;
    readOnly = environment.readOnly;
    logoutFailed = false;
    get adminUrl() { return administrationLink(this.router.url); }
    agency = document.querySelector<HTMLMetaElement>('meta[name="papigiras-agency"]')?.content || 'Administración';
    groups = [
        { title: 'Operaciones', items: [['dashboard', 'dashboard', 'Centro de mando'], ['maps', 'map', 'Mapa en vivo'], ['archivos', 'folder_open', 'Archivos de gira'], ['informes', 'bar_chart', 'Informes']] },
        { title: 'Gestión', items: [['tours', 'directions_bus', 'Giras'], ['passenger', 'groups', 'Pasajeros'], ['coordinator', 'badge', 'Coordinadores'], ['bus', 'airport_shuttle', 'Buses']] },
        { title: 'Catálogo', items: [['school', 'school', 'Colegios'], ['activities', 'flag', 'Actividades'], ['programs', 'article', 'Programas'], ['suppliers', 'storefront', 'Proveedores'], ['branch', 'business', 'Oficinas'], ['communes', 'place', 'Comunas']] }
    ];
    constructor(public router: Router, private auth: LoginService) { this.revealCurrentGroup(); }
    private navigation = this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => { this.open = false; this.revealCurrentGroup(); window.scrollTo(0, 0); });
    get title() { const url = this.router.url.split('?')[0]; for (const group of this.groups) {
        const found = group.items.find(i => '/' + i[0] === url);
        if (found)
            return found[2];
    } return 'Administración'; }
    @HostListener('document:keydown.escape')
    close() { if (this.open) { this.open = false; setTimeout(() => this.navToggle?.nativeElement.focus()); } }
    logout() {
        if (this.readOnly) {
            this.logoutFailed = false;
            this.auth.endConsultation().subscribe({
                next: () => this.router.navigateByUrl('/login'),
                error: () => this.logoutFailed = true
            });
            return;
        }
        localStorage.removeItem('token');
        this.router.navigateByUrl('/login');
    }
    ngOnDestroy() { this.navigation.unsubscribe(); }
}
